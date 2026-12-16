import { Link } from "@tanstack/react-router";
import { formatUiDate } from "../../shared/dates";
import { groupConcertsByDate } from "../lib/group-concerts";
import { useLanguage } from "../lib/language";

export function GroupConcerts({
  concerts,
  sharingKey,
  readOnly = false,
}: {
  concerts: readonly { id: string; title: string; date: string }[];
  sharingKey: string;
  readOnly?: boolean;
}) {
  const { t } = useLanguage();
  const { upcoming, undated, past } = groupConcertsByDate(concerts);
  const sections = [
    { label: "Upcoming", concerts: upcoming },
    { label: "Date to be decided", concerts: undated },
    { label: "Past events", concerts: past },
  ];

  return (
    <div className="space-y-4">
      {sections.map(
        (section) =>
          section.concerts.length > 0 && (
            <section key={section.label} className="space-y-2">
              <h3 className="text-sm font-semibold text-muted-foreground">{t(section.label)}</h3>
              <ul className="space-y-2">
                {section.concerts.map((concert) => (
                  <li key={concert.id}>
                    <Link
                      className={
                        readOnly
                          ? "block rounded-lg border p-4 hover:bg-accent"
                          : "concert-card block rounded-lg border p-3"
                      }
                      to={readOnly ? "/run-sheet/$concertId" : "/c/$concertId"}
                      params={{ concertId: concert.id }}
                      hash={`key=${sharingKey}`}
                    >
                      {readOnly ? (
                        <>
                          <span className="font-medium break-words">{concert.title}</span>
                          {concert.date && (
                            <span className="ml-2 text-sm text-muted-foreground">
                              {formatUiDate(concert.date)}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <h4 className="font-semibold break-words">{concert.title}</h4>
                          <span className="text-xs text-muted-foreground">
                            {concert.date ? formatUiDate(concert.date) : t("Date to be decided")}
                          </span>
                        </>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
    </div>
  );
}
