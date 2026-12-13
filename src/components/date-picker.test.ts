import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DatePicker } from "./date-picker";

describe("date picker", () => {
  it("exposes required and error state without changing optional pickers", () => {
    const required = renderToStaticMarkup(
      createElement(DatePicker, {
        id: "section-date",
        value: "",
        onChange: () => {},
        required: true,
        invalid: true,
      }),
    );
    expect(required).toContain('aria-required="true"');
    expect(required).toContain('aria-invalid="true"');
    expect(required).toContain('aria-describedby="section-date-error"');
    const optional = renderToStaticMarkup(
      createElement(DatePicker, { id: "date", value: "", onChange: () => {} }),
    );
    expect(optional).not.toContain('aria-required="true"');
    expect(optional).not.toContain('aria-invalid="true"');
  });
});
