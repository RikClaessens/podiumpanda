import { randomUUID } from "node:crypto";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectVersionsCommand,
  PutObjectCommand,
  S3Client,
  type GetObjectCommandOutput,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { z } from "zod";
import { cognitoSubSchema, draftKindSchema, draftSchema } from "../shared/personal.ts";
import { HttpError } from "./store.ts";

export const maxDraftBytes = 5 * 1024 * 1024;
const uploadExpirySeconds = 300;
const downloadExpirySeconds = 60;

export type DraftOwner = { scope: "account" | "anonymous"; id: string };

type ObjectMetadata = { contentLength?: number; contentType?: string };
type StagedObject = ObjectMetadata & { body: { transformToByteArray: () => Promise<Uint8Array> } };
type ObjectVersion = { key: string; versionId: string };
type ObjectVersionPage = {
  objects: ObjectVersion[];
  isTruncated?: boolean;
  nextKeyMarker?: string;
  nextVersionIdMarker?: string;
};
type DraftStorage = {
  headObject: (key: string) => Promise<ObjectMetadata>;
  getObject: (key: string) => Promise<StagedObject>;
  putObject: (key: string, bytes: Uint8Array) => Promise<void>;
  listVersions: (
    prefix: string,
    keyMarker?: string,
    versionIdMarker?: string,
  ) => Promise<ObjectVersionPage>;
  deleteVersions: (objects: ObjectVersion[]) => Promise<void>;
};
type DraftSigner = {
  createUpload: (
    key: string,
    maxBytes: number,
  ) => Promise<{ url: string; fields: Record<string, string> }>;
  createDownload: (key: string) => Promise<string>;
};
type DraftPointerStore = {
  getDraftPointer: (
    owner: DraftOwner,
    kind: "run-sheet" | "stage-plan",
  ) => Promise<{ versionId: string } | null>;
  putDraftPointer: (
    owner: DraftOwner,
    kind: "run-sheet" | "stage-plan",
    versionId: string,
  ) => Promise<void>;
  putDraftPointerIfAbsent?: (
    owner: DraftOwner,
    kind: "run-sheet" | "stage-plan",
    versionId: string,
  ) => Promise<boolean>;
};

function awsStorage(client: S3Client, bucket: string): DraftStorage {
  return {
    async headObject(key) {
      const result = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return { contentLength: result.ContentLength, contentType: result.ContentType };
    },
    async getObject(key) {
      let result: GetObjectCommandOutput;
      try {
        result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      } catch (error) {
        if (error instanceof Error && ["NotFound", "NoSuchKey"].includes(error.name))
          throw new HttpError(404, "The staged draft was not found.");
        throw error;
      }
      if (!result.Body) throw new HttpError(404, "The staged draft was not found.");
      return {
        contentLength: result.ContentLength,
        contentType: result.ContentType,
        body: result.Body,
      };
    },
    async putObject(key, bytes) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: bytes,
          ContentType: "application/json",
        }),
      );
    },
    async listVersions(prefix, keyMarker, versionIdMarker) {
      const result = await client.send(
        new ListObjectVersionsCommand({
          Bucket: bucket,
          Prefix: prefix,
          KeyMarker: keyMarker,
          VersionIdMarker: versionIdMarker,
        }),
      );
      const versions = [...(result.Versions ?? []), ...(result.DeleteMarkers ?? [])];
      return {
        objects: versions.map((version) => {
          if (!version.Key || !version.VersionId)
            throw new Error("S3 returned an incomplete object version.");
          return { key: version.Key, versionId: version.VersionId };
        }),
        isTruncated: result.IsTruncated,
        nextKeyMarker: result.NextKeyMarker,
        nextVersionIdMarker: result.NextVersionIdMarker,
      };
    },
    async deleteVersions(objects) {
      for (let index = 0; index < objects.length; index += 1000) {
        const result = await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: {
              Objects: objects.slice(index, index + 1000).map(({ key, versionId }) => ({
                Key: key,
                VersionId: versionId,
              })),
              Quiet: true,
            },
          }),
        );
        if (result.Errors?.length) throw new Error("S3 could not delete all draft versions.");
      }
    },
  };
}

function awsSigner(client: S3Client, bucket: string): DraftSigner {
  return {
    async createUpload(key, maxBytes) {
      const upload = await createPresignedPost(client, {
        Bucket: bucket,
        Key: key,
        Expires: uploadExpirySeconds,
        Fields: { "Content-Type": "application/json" },
        Conditions: [
          ["content-length-range", 1, maxBytes],
          ["eq", "$Content-Type", "application/json"],
        ],
      });
      return { url: upload.url, fields: upload.fields };
    },
    createDownload(key) {
      return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: downloadExpirySeconds,
      });
    },
  };
}

export class DraftStore {
  private storage: DraftStorage;
  private signer: DraftSigner;
  private pointers?: DraftPointerStore;

  constructor(
    bucket: string,
    storage?: DraftStorage,
    signer?: DraftSigner,
    pointers?: DraftPointerStore,
  ) {
    const bucketName = z.string().min(1).parse(bucket);
    if (storage && signer) {
      this.storage = storage;
      this.signer = signer;
    } else {
      const client = new S3Client({});
      this.storage = storage ?? awsStorage(client, bucketName);
      this.signer = signer ?? awsSigner(client, bucketName);
    }
    this.pointers = pointers;
  }

  async createStage(owner: DraftOwner, kind: string) {
    const draftKind = draftKindSchema.parse(kind);
    const stagingId = randomUUID();
    const key = this.stagedKey(owner, draftKind, stagingId);
    const upload = await this.signer.createUpload(key, maxDraftBytes);
    return { stagingId, ...upload };
  }

  async createDownload(owner: DraftOwner, kind: string, stagingId: string) {
    const key = this.stagedKey(owner, kind, stagingId);
    await this.readMetadata(key);
    return { url: await this.signer.createDownload(key) };
  }

  async validateStage(owner: DraftOwner, kind: string, stagingId: string) {
    const draftKind = draftKindSchema.parse(kind);
    const key = this.stagedKey(owner, draftKind, stagingId);
    const bytes = await this.readValidatedStage(key, draftKind);
    return { kind: draftKind, byteLength: bytes.byteLength };
  }

  async commitStage(owner: DraftOwner, kind: string, stagingId: string) {
    if (!this.pointers) throw new Error("Draft pointer storage must be configured.");
    const draftKind = draftKindSchema.parse(kind);
    const stagingKey = this.stagedKey(owner, draftKind, stagingId);
    const bytes = await this.readValidatedStage(stagingKey, draftKind);
    const versionId = randomUUID();
    const key = this.canonicalKey(owner, draftKind, versionId);
    await this.storage.putObject(key, bytes);
    await this.pointers.putDraftPointer(owner, draftKind, versionId);
    return { versionId };
  }

  async getDraft(owner: DraftOwner, kind: string) {
    if (!this.pointers) throw new Error("Draft pointer storage must be configured.");
    const draftKind = draftKindSchema.parse(kind);
    const pointer = await this.pointers.getDraftPointer(owner, draftKind);
    if (!pointer) return null;
    const versionId = z.uuid().parse(pointer.versionId);
    const key = this.canonicalKey(owner, draftKind, versionId);
    await this.readMetadata(key);
    return { versionId, url: await this.signer.createDownload(key) };
  }

  async importDraft(source: DraftOwner, destination: DraftOwner, kind: string) {
    if (!this.pointers?.putDraftPointerIfAbsent)
      throw new Error("Conditional draft pointer storage must be configured.");
    const draftKind = draftKindSchema.parse(kind);
    const current = await this.pointers.getDraftPointer(destination, draftKind);
    if (current) return { status: "existing" as const, versionId: current.versionId };
    const sourcePointer = await this.pointers.getDraftPointer(source, draftKind);
    if (!sourcePointer) throw new HttpError(404, "The source draft was not found.");
    const sourceKey = this.canonicalKey(source, draftKind, sourcePointer.versionId);
    const bytes = await this.readValidatedStage(sourceKey, draftKind);
    const versionId = randomUUID();
    const destinationKey = this.canonicalKey(destination, draftKind, versionId);
    await this.storage.putObject(destinationKey, bytes);
    const imported = await this.pointers.putDraftPointerIfAbsent(destination, draftKind, versionId);
    if (imported) return { status: "imported" as const, versionId };
    const winner = await this.pointers.getDraftPointer(destination, draftKind);
    if (!winner) throw new Error("The draft import lost its pointer race without a winner.");
    return { status: "existing" as const, versionId: winner.versionId };
  }

  async deleteAccountObjects(accountId: string) {
    const ownerPath = `account/${cognitoSubSchema.parse(accountId)}`;
    for (const prefix of [`staged/${ownerPath}/`, `drafts/${ownerPath}/`]) {
      let keyMarker: string | undefined;
      let versionIdMarker: string | undefined;
      while (true) {
        const page = await this.storage.listVersions(prefix, keyMarker, versionIdMarker);
        await this.storage.deleteVersions(page.objects);
        if (!page.isTruncated) break;
        if (!page.nextKeyMarker || !page.nextVersionIdMarker)
          throw new Error("S3 object-version pagination did not include its next markers.");
        if (page.nextKeyMarker === keyMarker && page.nextVersionIdMarker === versionIdMarker)
          throw new Error("S3 object-version pagination did not advance.");
        keyMarker = page.nextKeyMarker;
        versionIdMarker = page.nextVersionIdMarker;
      }
    }
  }

  private async readValidatedStage(key: string, draftKind: "run-sheet" | "stage-plan") {
    const metadata = await this.readMetadata(key);
    const object = await this.storage.getObject(key);
    this.validateMetadata(object);
    const bytes = await object.body.transformToByteArray();
    if (bytes.byteLength > maxDraftBytes) throw new HttpError(413, "The draft is too large.");
    if (metadata.contentLength !== bytes.byteLength)
      throw new HttpError(400, "The staged draft changed while it was being validated.");
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new HttpError(400, "The staged draft is not valid UTF-8.");
    }
    let content: unknown;
    try {
      content = JSON.parse(text);
    } catch {
      throw new HttpError(400, "The staged draft is not valid JSON.");
    }
    const parsed = draftSchema.safeParse(content);
    if (!parsed.success || parsed.data.kind !== draftKind)
      throw new HttpError(400, "The staged draft is invalid for this tool.");
    return bytes;
  }

  private async readMetadata(key: string) {
    let metadata: ObjectMetadata;
    try {
      metadata = await this.storage.headObject(key);
    } catch (error) {
      if (error instanceof Error && ["NotFound", "NoSuchKey"].includes(error.name))
        throw new HttpError(404, "The draft was not found.");
      throw error;
    }
    this.validateMetadata(metadata);
    return metadata;
  }

  private validateMetadata(metadata: ObjectMetadata) {
    if (metadata.contentType !== "application/json")
      throw new HttpError(400, "The staged draft must be JSON.");
    if (
      !Number.isSafeInteger(metadata.contentLength) ||
      metadata.contentLength === undefined ||
      metadata.contentLength < 1
    )
      throw new HttpError(400, "The staged draft has an invalid size.");
    if (metadata.contentLength > maxDraftBytes) throw new HttpError(413, "The draft is too large.");
  }

  private stagedKey(owner: DraftOwner, kind: string, stagingId: string) {
    const draftKind = draftKindSchema.parse(kind);
    const stage = z.uuid().parse(stagingId);
    return `staged/${this.ownerPath(owner)}/${draftKind}/${stage}.json`;
  }

  private canonicalKey(owner: DraftOwner, kind: string, versionId: string) {
    const draftKind = draftKindSchema.parse(kind);
    const version = z.uuid().parse(versionId);
    return `drafts/${this.ownerPath(owner)}/${draftKind}/${version}.json`;
  }

  private ownerPath(owner: DraftOwner) {
    const scope = z.enum(["account", "anonymous"]).parse(owner.scope);
    const id = (scope === "account" ? cognitoSubSchema : z.uuid()).parse(owner.id);
    return `${scope}/${id}`;
  }
}
