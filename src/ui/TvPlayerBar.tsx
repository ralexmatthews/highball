import {
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { GameState, PlayerId } from "../engine/index.ts";
import { PLAYER_HEX, PLAYER_INK } from "../render/colors.ts";
import { money, shortMoney } from "./format.ts";
import { headlineFloor, tvTickets, type TvTicket } from "./tvTicket.ts";

// With this many players, railroad cards drop their price to fit.
const CHIPS_FROM = 5;

// Shrinks a one-line element's font until its text fits, down to `floor` of its CSS size.
function useFitText<T extends HTMLElement>(text: string, floor: number) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !text) return;
    const fit = () => {
      el.style.fontSize = "";
      const base = parseFloat(getComputedStyle(el).fontSize);
      let size = base;
      while (el.scrollWidth > el.clientWidth && size > base * floor) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [text, floor]);
  return ref;
}

function Ticket({
  t,
  chips,
  floor,
  onTap,
  open,
}: {
  t: TvTicket;
  chips: boolean;
  floor: number;
  onTap?: () => void;
  open: boolean;
}) {
  const headline = useFitText<HTMLDivElement>(t.headline, floor);
  const hex = PLAYER_HEX[t.color];
  const tap = onTap
    ? {
        role: "button",
        tabIndex: 0,
        "aria-expanded": open,
        onClick: onTap,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          onTap();
        },
      }
    : {};
  return (
    <div
      className={`tv-ticket${t.active ? " active" : ""}${t.out ? " out" : ""}${onTap ? " tappable" : ""}`}
      style={{ "--player": hex } as CSSProperties}
      {...tap}
    >
      <div className="tv-ticket-head">
        <b>{t.name}</b>
        {t.bot && <span className="tv-ticket-bot">bot</span>}
        <span className="tv-ticket-train">{t.train}</span>
      </div>
      <div className="tv-ticket-trip" ref={headline}>
        {t.headline}
      </div>
      {t.line && (
        <div className="tv-ticket-line">
          {t.line.kind === "pays" ? (
            <>
              pays <b className="tv-ticket-pays">{money(t.line.amount)}</b>
            </>
          ) : (
            <>
              <span className="tv-ticket-badge">Declared</span> heading home
            </>
          )}
        </div>
      )}
      {(t.home || t.cash !== null) && (
        <div className="tv-ticket-home">
          <span>{t.home && `Home ${t.home}`}</span>
          {t.cash !== null && <b>{money(t.cash)}</b>}
        </div>
      )}
      {t.owes.length > 0 && (
        <div className="tv-ticket-owes">
          Owes on arrival:{" "}
          {t.owes.map((o, i) => (
            <span key={o.name}>
              {i > 0 && " · "}
              {o.color && (
                <span
                  className="tv-ticket-dot"
                  style={{ background: PLAYER_HEX[o.color] }}
                />
              )}
              {o.name} <b>{money(o.amount)}</b>
            </span>
          ))}
        </div>
      )}
      {t.railroads.length > 0 && (
        <div className="tv-ticket-roads">
          {t.railroads.map((r) => (
            <span
              key={r.code}
              className="tv-ticket-road"
              style={{ background: hex, color: PLAYER_INK[t.color] }}
            >
              {r.code}
              {!chips && <small>{shortMoney(r.price)}</small>}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// Every player's ticket, in turn order, along the bottom of the TV.
// With `onPick`, human tickets open `panel` above them.
export function TvPlayerBar({
  game,
  picked = null,
  onPick,
  panel,
}: {
  game: GameState;
  picked?: PlayerId | null;
  onPick?: (id: PlayerId | null) => void;
  panel?: ReactNode;
}) {
  const tickets = tvTickets(game);
  const chips = tickets.length >= CHIPS_FROM;
  const openCell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picked === null || !onPick) return;
    const close = (e: PointerEvent) => {
      if (!openCell.current?.contains(e.target as Node)) onPick(null);
    };
    addEventListener("pointerdown", close, true);
    return () => removeEventListener("pointerdown", close, true);
  }, [picked, onPick]);
  return (
    <div
      className="tv-bar"
      style={{
        gridTemplateColumns: `repeat(${tickets.length}, minmax(0, 1fr))`,
      }}
    >
      {tickets.map((t) => {
        const open = picked === t.id;
        return (
          <div
            key={t.id}
            className="tv-ticket-cell"
            ref={open ? openCell : undefined}
          >
            {open && panel && <div className="tv-ticket-pop">{panel}</div>}
            <Ticket
              t={t}
              chips={chips}
              floor={headlineFloor(tickets.length)}
              open={open}
              onTap={
                onPick && !t.bot ? () => onPick(open ? null : t.id) : undefined
              }
            />
          </div>
        );
      })}
    </div>
  );
}
