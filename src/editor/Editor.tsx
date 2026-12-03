import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import statesUrl from "us-atlas/states-albers-10m.json?url";
import { CITIES, TWIN_CITIES } from "../data/cities.ts";
import { project } from "../data/geo.ts";
import { BOARD } from "../data/board.ts";
import {
  formatTrack,
  type DotKind,
  type NodeRef,
  type TrackData,
} from "../data/track.ts";
import { drawBaseMap, type StatesTopology } from "../render/baseMap.ts";
import {
  BOARD_MAX_X,
  BOARD_MAX_Y,
  BOARD_MIN_X,
  BOARD_MIN_Y,
} from "../render/coords.ts";
import {
  addDot,
  allLinks,
  connectCrossing,
  crossedDots,
  extendPath,
  finishPath,
  insertDot,
  moveDot,
  openCrossings,
  pieceCount,
  pieces,
  tidyTrack,
  removeDot,
  removeLink,
  setDotKind,
  startAt,
  strayDots,
  type LinkRef,
} from "./trackOps.ts";

const CITY_POS = new Map<NodeRef, [number, number]>(
  CITIES.map((c) => [c.name, project(c.lon, c.lat)]),
);
const TWIN_OF = new Map<NodeRef, NodeRef>(TWIN_CITIES.map(([a, b]) => [b, a]));
const sameNode = (a: NodeRef, b: NodeRef) =>
  (TWIN_OF.get(a) ?? a) === (TWIN_OF.get(b) ?? b);

function posIn(t: TrackData) {
  const dots = new Map(t.dots.map((d) => [d.id, d]));
  return (ref: NodeRef): [number, number] | null => {
    if (typeof ref === "string") return CITY_POS.get(ref) ?? null;
    const d = dots.get(ref);
    return d ? [d.x, d.y] : null;
  };
}

// "cross": lines crossing with no node. "dot": regular dots where lines cross.
type ReviewKind = "cross" | "dot";

function reviewPoints(t: TrackData, kind: ReviewKind): [number, number][] {
  const at = posIn(t);
  if (kind === "cross")
    return openCrossings(t, at, sameNode).map((c) => [c.x, c.y]);
  return crossedDots(t).flatMap((id) => {
    const p = at(id);
    return p ? [p] : [];
  });
}

// Colors come from the saved track, so they update after the next reload.
const ROAD = new Map(BOARD.railroads.map((r) => [r.id, r]));
const BOARD_W = BOARD_MAX_X - BOARD_MIN_X;
const BOARD_H = BOARD_MAX_Y - BOARD_MIN_Y;
const SNAP_PX = 9;
const DRAG_PX = 4;
const LANE_PX = 3.5;

// Visible map window: top-left corner and width in map units. Height follows the element's aspect.
interface View {
  x: number;
  y: number;
  w: number;
}

type Hit =
  | { kind: "node"; ref: NodeRef }
  | { kind: "link"; link: LinkRef; x: number; y: number }
  | null;

interface Drawing {
  railroad: string;
  path: number;
}

type SaveStatus = "loading" | "saved" | "saving" | "error";

function segDistance(
  px: number,
  py: number,
  [x1, y1]: [number, number],
  [x2, y2]: [number, number],
): { d: number; x: number; y: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t =
    len2 === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  const x = x1 + dx * t;
  const y = y1 + dy * t;
  return { d: Math.hypot(px - x, py - y), x, y };
}

// Whole board centred in a w×h pixel view.
function fitView(w: number, h: number): View {
  const vw = Math.max(BOARD_W, (BOARD_H * w) / h);
  const vh = (vw * h) / w;
  return {
    x: BOARD_MIN_X - (vw - BOARD_W) / 2,
    y: BOARD_MIN_Y - (vh - BOARD_H) / 2,
    w: vw,
  };
}

function useBaseMap(): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    void fetch(statesUrl)
      .then((r) => r.json() as Promise<StatesTopology>)
      .then((topo) => {
        drawBaseMap(topo, 2400).toBlob((blob) => {
          if (!alive || !blob) return;
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        });
      });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);
  return url;
}

export function Editor() {
  const baseMap = useBaseMap();
  const [track, setTrack] = useState<TrackData | null>(null);
  const [past, setPast] = useState<TrackData[]>([]);
  const [future, setFuture] = useState<TrackData[]>([]);
  const [status, setStatus] = useState<SaveStatus>("loading");
  const [selected, setSelected] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [tool, setTool] = useState<DotKind>("dot");
  const [onlySelected, setOnlySelected] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  const [hover, setHover] = useState<Hit>(null);
  const [focus, setFocus] = useState<[number, number][]>([]);
  const [review, setReview] = useState<{
    kind: ReviewKind;
    index: number;
  } | null>(null);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [view, setView] = useState<View>({
    x: BOARD_MIN_X,
    y: BOARD_MIN_Y,
    w: BOARD_W,
  });
  const [size, setSize] = useState({ w: 1, h: 1 });
  const svgRef = useRef<SVGSVGElement>(null);
  const fitted = useRef(false);
  const down = useRef<{
    sx: number;
    sy: number;
    view: View;
    dot: number | null;
    moved: boolean;
  } | null>(null);

  // Load once; saving waits until this succeeds so a failed load never overwrites the file.
  useEffect(() => {
    void fetch("/__track")
      .then((r) => {
        if (!r.ok) throw new Error(r.statusText);
        return r.json() as Promise<TrackData>;
      })
      .then((t) => {
        setTrack(tidyTrack(t));
        setStatus("saved");
      })
      .catch(() => setStatus("error"));
  }, []);

  const lastSaved = useRef<string | null>(null);
  useEffect(() => {
    if (!track) return;
    const text = formatTrack(track);
    if (lastSaved.current === null) {
      lastSaved.current = text;
      return;
    }
    if (text === lastSaved.current) return;
    setStatus("saving");
    const timer = setTimeout(() => {
      void fetch("/__track", { method: "PUT", body: text })
        .then((r) => {
          if (!r.ok) throw new Error(r.statusText);
          lastSaved.current = text;
          setStatus("saved");
        })
        .catch(() => setStatus("error"));
    }, 350);
    return () => clearTimeout(timer);
  }, [track]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize({ w: Math.max(1, width), h: Math.max(1, height) });
      if (!fitted.current && width > 0) {
        fitted.current = true;
        setView(fitView(width, height));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const upp = view.w / size.w; // map units per screen pixel
  const viewH = size.h * upp;

  const fit = useCallback(() => setView(fitView(size.w, size.h)), [size]);

  const dotById = useMemo(
    () => new Map((track?.dots ?? []).map((d) => [d.id, d])),
    [track],
  );
  const pos = useMemo(
    () => posIn(track ?? { dots: [], railroads: {} }),
    [track],
  );
  const links = useMemo(() => (track ? allLinks(track) : []), [track]);
  const strays = useMemo(() => new Set(track ? strayDots(track) : []), [track]);
  const opens = useMemo(
    () => (track ? openCrossings(track, pos, sameNode) : []),
    [track, pos],
  );
  const crossed = useMemo(() => (track ? crossedDots(track) : []), [track]);

  const toMap = (clientX: number, clientY: number): [number, number] => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return [0, 0];
    return [
      view.x + (clientX - r.left) * upp,
      view.y + (clientY - r.top) * upp,
    ];
  };

  const hitTest = (x: number, y: number): Hit => {
    const reach = SNAP_PX * upp;
    let best: Hit = null;
    let bestD = reach;
    for (const [ref, p] of CITY_POS) {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < bestD) {
        bestD = d;
        best = { kind: "node", ref };
      }
    }
    for (const dot of track?.dots ?? []) {
      const d = Math.hypot(dot.x - x, dot.y - y);
      if (d < bestD) {
        bestD = d;
        best = { kind: "node", ref: dot.id };
      }
    }
    if (best) return best;
    let linkD = reach * 0.7;
    for (const l of links) {
      const a = pos(l.a);
      const b = pos(l.b);
      if (!a || !b) continue;
      const s = segDistance(x, y, a, b);
      // Prefer the selected railroad's links when lines overlap.
      const d = l.railroad === selected ? s.d * 0.6 : s.d;
      if (d < linkD) {
        linkD = d;
        best = { kind: "link", link: l, x: s.x, y: s.y };
      }
    }
    return best;
  };

  const commit = (next: TrackData) => {
    if (!track || next === track) return;
    setPast((p) => [...p.slice(-199), track]);
    setFuture([]);
    setTrack(next);
  };

  const finish = () => {
    if (track && drawing) setTrack(finishPath(track, drawing.railroad));
    setDrawing(null);
  };

  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev || !track) return;
    setPast(past.slice(0, -1));
    setFuture([track, ...future]);
    setTrack(tidyTrack(prev));
    setDrawing(null);
  };

  const redo = () => {
    const next = future[0];
    if (!next || !track) return;
    setFuture(future.slice(1));
    setPast([...past, track]);
    setTrack(tidyTrack(next));
    setDrawing(null);
  };

  // Zooms to show some points and rings them until the next click.
  const showPoints = (points: [number, number][]) => {
    if (!points.length) return;
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const [x0, x1, y0, y1] = [
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...ys),
      Math.max(...ys),
    ];
    const aspect = size.w / size.h;
    const w = Math.min(
      BOARD_W,
      Math.max(80, (x1 - x0) * 2.5, (y1 - y0) * 2.5 * aspect),
    );
    const h = w / aspect;
    setView({ x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w });
    setFocus(points);
  };

  // Shows review item `index` (wrapping) in track `t`, or ends the review when none are left.
  const goTo = (kind: ReviewKind, index: number, t = track) => {
    if (!t) return;
    const points = reviewPoints(t, kind);
    const i = ((index % points.length) + points.length) % points.length;
    const p = points[i];
    if (!p) {
      setReview(null);
      setFocus([]);
      return;
    }
    setReview({ kind, index: i });
    showPoints([p]);
  };

  const fixReviewed = () => {
    if (!track || !review) return;
    let next: TrackData | null = null;
    if (review.kind === "cross") {
      const c = opens[review.index];
      if (c) [next] = connectCrossing(track, c);
    } else {
      const id = crossed[review.index];
      if (id !== undefined) next = setDotKind(track, id, "crossing");
    }
    if (!next) return;
    commit(next);
    goTo(review.kind, review.index, next);
  };

  const strayIndex = useRef(0);
  const showNextStray = () => {
    const list = [...strays];
    const id = list[strayIndex.current++ % list.length];
    const p = id === undefined ? null : pos(id);
    if (p) showPoints([p]);
  };

  const showSmallestPiece = (railroad: string) => {
    if (!track) return;
    select(railroad);
    const smallest = pieces(track, railroad).at(-1) ?? [];
    showPoints(
      smallest
        .map((r) => pos(r))
        .filter((p): p is [number, number] => p !== null),
    );
  };

  const select = (id: string | null) => {
    finish();
    setSelected(id);
  };

  const click = (x: number, y: number, e: React.PointerEvent) => {
    if (!track) return;
    const hit = hitTest(x, y);
    if (e.altKey) {
      if (hit?.kind === "link") {
        commit(
          removeLink(track, hit.link.railroad, hit.link.path, hit.link.link),
        );
        setDrawing(null);
      }
      return;
    }
    if (hit?.kind === "link" && !drawing) {
      if (e.shiftKey) {
        const [t] = insertDot(
          track,
          hit.link.a,
          hit.link.b,
          hit.x,
          hit.y,
          tool,
        );
        commit(t);
      } else select(hit.link.railroad);
      return;
    }
    if (!selected) return;
    let t = track;
    let ref: NodeRef;
    if (hit?.kind === "node") ref = hit.ref;
    else if (hit?.kind === "link")
      [t, ref] = insertDot(t, hit.link.a, hit.link.b, hit.x, hit.y, tool);
    else [t, ref] = addDot(t, x, y, tool);

    if (drawing && drawing.railroad === selected) {
      const path = t.railroads[selected]?.[drawing.path];
      if (hit?.kind === "node" && path && path[path.length - 1] === ref) {
        finish();
        return;
      }
      commit(extendPath(t, selected, drawing.path, ref));
    } else {
      const [next, path] = startAt(t, selected, ref);
      commit(next);
      setDrawing({ railroad: selected, path });
    }
  };

  // Keyboard handler sees the latest state through a ref.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (e.key === "Escape" && review) {
      setReview(null);
      setFocus([]);
    } else if (e.key.toLowerCase() === "n" && !mod && review) {
      goTo(review.kind, review.index + (e.shiftKey ? -1 : 1));
    } else if (
      ((e.key.toLowerCase() === "c" && review?.kind === "cross") ||
        (e.key.toLowerCase() === "t" && review?.kind === "dot")) &&
      !mod
    ) {
      fixReviewed();
    } else if (e.key === "Escape" || e.key === "Enter") {
      if (drawing) finish();
      else select(null);
    } else if ((e.key === "Backspace" || e.key === "Delete") && track) {
      if (hover?.kind === "node" && typeof hover.ref === "number") {
        commit(removeDot(track, hover.ref));
        setDrawing(null);
        setHover(null);
      }
    } else if (e.key.toLowerCase() === "x" && !mod) {
      setTool((k) => (k === "dot" ? "crossing" : "dot"));
    } else if (e.key.toLowerCase() === "t" && !mod && track) {
      if (hover?.kind === "node" && typeof hover.ref === "number") {
        const d = dotById.get(hover.ref);
        if (d)
          commit(
            setDotKind(track, d.id, d.kind === "dot" ? "crossing" : "dot"),
          );
      }
    } else if (e.key.toLowerCase() === "f" && !mod) fit();
  };
  useLayoutEffect(() => {
    keyRef.current = onKey;
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => {
        const k = v.w / r.width;
        const mx = v.x + (e.clientX - r.left) * k;
        const my = v.y + (e.clientY - r.top) * k;
        const w = Math.min(
          1600,
          Math.max(30, v.w * Math.exp(e.deltaY * 0.0015)),
        );
        const s = w / v.w;
        return { x: mx - (mx - v.x) * s, y: my - (my - v.y) * s, w };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    setFocus([]);
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = toMap(e.clientX, e.clientY);
    const hit = hitTest(x, y);
    down.current = {
      sx: e.clientX,
      sy: e.clientY,
      view,
      dot:
        hit?.kind === "node" && typeof hit.ref === "number" && !e.altKey
          ? hit.ref
          : null,
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const [x, y] = toMap(e.clientX, e.clientY);
    setCursor([x, y]);
    const d = down.current;
    if (!d) {
      setHover(hitTest(x, y));
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > DRAG_PX) {
      d.moved = true;
      if (d.dot !== null && track) {
        setPast((p) => [...p.slice(-199), track]);
        setFuture([]);
      }
    }
    if (!d.moved) return;
    if (d.dot !== null && track) setTrack(moveDot(track, d.dot, x, y));
    else
      setView({
        ...d.view,
        x: d.view.x - (e.clientX - d.sx) * upp,
        y: d.view.y - (e.clientY - d.sy) * upp,
      });
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = down.current;
    down.current = null;
    if (!d || d.moved) return;
    const [x, y] = toMap(e.clientX, e.clientY);
    click(x, y, e);
  };

  // Lane offsets so railroads sharing a link draw side by side.
  const drawnLinks = useMemo(() => {
    const groups = new Map<string, LinkRef[]>();
    for (const l of links) {
      const key = [String(l.a), String(l.b)].sort().join("|");
      const g = groups.get(key) ?? [];
      if (!g.some((m) => m.railroad === l.railroad)) g.push(l);
      groups.set(key, g);
    }
    const out: { l: LinkRef; a: [number, number]; b: [number, number] }[] = [];
    for (const g of groups.values()) {
      g.sort((p, q) => p.railroad.localeCompare(q.railroad));
      g.forEach((l, i) => {
        const pa = pos(l.a);
        const pb = pos(l.b);
        if (!pa || !pb) return;
        const [lo, hi] = String(l.a) < String(l.b) ? [pa, pb] : [pb, pa];
        const len = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) || 1;
        const off = (i - (g.length - 1) / 2) * Math.min(LANE_PX * upp, 2.4);
        const nx = (-(hi[1] - lo[1]) / len) * off;
        const ny = ((hi[0] - lo[0]) / len) * off;
        out.push({
          l,
          a: [pa[0] + nx, pa[1] + ny],
          b: [pb[0] + nx, pb[1] + ny],
        });
      });
    }
    return out;
  }, [links, pos, upp]);

  const linkCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of links) m.set(l.railroad, (m.get(l.railroad) ?? 0) + 1);
    return m;
  }, [links]);

  const drawingPath =
    drawing && track ? track.railroads[drawing.railroad]?.[drawing.path] : null;
  const tail = drawingPath ? drawingPath[drawingPath.length - 1] : undefined;
  const tailPos = tail === undefined ? null : pos(tail);
  const hoverPos =
    hover?.kind === "node"
      ? pos(hover.ref)
      : hover?.kind === "link"
        ? ([hover.x, hover.y] as [number, number])
        : null;
  const rubberEnd = hoverPos ?? cursor;
  const guide = selected && showGuide ? ROAD.get(selected) : undefined;
  const px = (n: number) => n * upp;
  // Screen-pixel size that shrinks with the map once zoomed out past `cap` map units.
  const pxCap = (n: number, cap: number) => Math.min(n * upp, cap);

  return (
    <div className="editor">
      <aside className="side">
        <h1>Track editor</h1>
        <div className={`status ${status}`}>
          {status === "loading"
            ? "Loading…"
            : status === "saving"
              ? "Saving…"
              : status === "saved"
                ? "Saved to src/data/track.json"
                : "Can't reach the dev server. Changes aren't being saved."}
        </div>
        <div className="row">
          <span>Place:</span>
          <button
            type="button"
            className={tool === "dot" ? "on" : ""}
            onClick={() => setTool("dot")}
          >
            ● Dot
          </button>
          <button
            type="button"
            className={tool === "crossing" ? "on" : ""}
            onClick={() => setTool("crossing")}
          >
            ◇ Crossing
          </button>
        </div>
        <label className="row">
          <input
            type="checkbox"
            checked={onlySelected}
            onChange={(e) => setOnlySelected(e.target.checked)}
          />
          Only show the selected railroad
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={showGuide}
            onChange={(e) => setShowGuide(e.target.checked)}
          />
          Show its old routes as a guide
        </label>
        <div className="row">
          <button type="button" onClick={undo} disabled={!past.length}>
            Undo
          </button>
          <button type="button" onClick={redo} disabled={!future.length}>
            Redo
          </button>
          <button type="button" onClick={fit}>
            Fit map
          </button>
        </div>
        <div className="counts">
          {track?.dots.filter((d) => d.kind === "dot").length ?? 0} dots ·{" "}
          {track?.dots.filter((d) => d.kind === "crossing").length ?? 0}{" "}
          crossings
          {strays.size > 0 && (
            <>
              {" · "}
              <button
                type="button"
                className="warn-btn"
                onClick={showNextStray}
              >
                {strays.size} unused: show
              </button>
            </>
          )}
        </div>
        {(opens.length > 0 || crossed.length > 0 || review) && (
          <div className="review">
            {opens.length > 0 && (
              <button
                type="button"
                className={`warn-btn ${review?.kind === "cross" ? "on" : ""}`}
                onClick={() => goTo("cross", 0)}
              >
                {opens.length} lines cross with no dot: review
              </button>
            )}
            {crossed.length > 0 && (
              <button
                type="button"
                className={review?.kind === "dot" ? "on" : ""}
                onClick={() => goTo("dot", 0)}
              >
                {crossed.length} dots where lines cross: review
              </button>
            )}
            {review?.kind === "cross" && (
              <p>
                {review.index + 1} of {opens.length}. <kbd>C</kbd> joins the
                lines with a crossing (no space), or click the line with{" "}
                <kbd>⇧</kbd> to add a dot instead. <kbd>N</kbd> / <kbd>⇧N</kbd>{" "}
                next/back, <kbd>Esc</kbd> stop.
              </p>
            )}
            {review?.kind === "dot" && (
              <p>
                {review.index + 1} of {crossed.length}. If the board has no dot
                here, <kbd>T</kbd> makes it a crossing (no space). Otherwise{" "}
                <kbd>N</kbd> to leave it. <kbd>⇧N</kbd> back, <kbd>Esc</kbd>{" "}
                stop.
              </p>
            )}
          </div>
        )}
        <ul className="roads">
          {BOARD.railroads.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className={selected === r.id ? "on" : ""}
                onClick={() => select(selected === r.id ? null : r.id)}
              >
                <span className="chip" style={{ background: r.color }} />
                <b>{r.code}</b>
                <span className="name">{r.name}</span>
                <span className="n">
                  {track && pieceCount(track, r.id) > 1 && (
                    <span
                      className="warn"
                      title="Show the smallest separate piece"
                      onClick={(e) => {
                        e.stopPropagation();
                        showSmallestPiece(r.id);
                      }}
                    >
                      {pieceCount(track, r.id)} pieces ·{" "}
                    </span>
                  )}
                  {linkCount.get(r.id) ?? 0}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <details className="help" open>
          <summary>How to draw</summary>
          <ul>
            <li>
              Pick a railroad, then click along its line. Empty map adds a dot;
              a city or dot joins it.
            </li>
            <li>
              Clicking another line while drawing drops a shared dot onto it.
            </li>
            <li>
              Click the last point again, or press Esc, Enter or right-click, to
              finish. Clicking a line's end picks it back up.
            </li>
            <li>
              Drag a dot to move it. Drag empty map to pan, scroll to zoom, F to
              fit.
            </li>
            <li>
              Hover a dot: Delete removes it, T switches dot/crossing. X
              switches what you place.
            </li>
            <li>
              Shift-click a line to add a dot to it. Alt-click a line to cut
              that link.
            </li>
            <li>⌘Z / ⇧⌘Z undo and redo.</li>
            <li>
              The game uses a railroad's drawn track as soon as it has any.
              Until then it keeps the old straight city-to-city route.
            </li>
          </ul>
        </details>
      </aside>
      <svg
        ref={svgRef}
        className="map"
        viewBox={`${view.x} ${view.y} ${view.w} ${viewH}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => {
          setCursor(null);
          setHover(null);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          finish();
        }}
      >
        {baseMap && (
          <image
            href={baseMap}
            x={BOARD_MIN_X}
            y={BOARD_MIN_Y}
            width={BOARD_W}
            height={BOARD_H}
            preserveAspectRatio="none"
          />
        )}
        {guide &&
          guide.routes.flatMap((route, ri) =>
            route.slice(1).map((to, i) => {
              const a = CITY_POS.get(route[i] ?? "");
              const b = CITY_POS.get(to);
              if (!a || !b) return null;
              return (
                <line
                  key={`g${ri}-${i}`}
                  x1={a[0]}
                  y1={a[1]}
                  x2={b[0]}
                  y2={b[1]}
                  stroke={guide.color}
                  strokeOpacity={0.45}
                  strokeWidth={px(2)}
                  strokeDasharray={`${px(2)} ${px(5)}`}
                />
              );
            }),
          )}
        {drawnLinks.map(({ l, a, b }) => {
          const mine = l.railroad === selected;
          if (onlySelected && selected && !mine) return null;
          const hovered =
            hover?.kind === "link" &&
            hover.link.railroad === l.railroad &&
            hover.link.path === l.path &&
            hover.link.link === l.link;
          return (
            <line
              key={`${l.railroad}-${l.path}-${l.link}`}
              x1={a[0]}
              y1={a[1]}
              x2={b[0]}
              y2={b[1]}
              stroke={ROAD.get(l.railroad)?.color ?? "#000"}
              strokeOpacity={selected && !mine ? 0.4 : 1}
              strokeWidth={pxCap(
                hovered ? 5 : mine ? 3.2 : 2.4,
                hovered ? 2.6 : 1.4,
              )}
              strokeLinecap="round"
            />
          );
        })}
        {tailPos && rubberEnd && (
          <line
            x1={tailPos[0]}
            y1={tailPos[1]}
            x2={rubberEnd[0]}
            y2={rubberEnd[1]}
            stroke={ROAD.get(drawing?.railroad ?? "")?.color ?? "#000"}
            strokeWidth={px(2)}
            strokeDasharray={`${px(4)} ${px(3)}`}
            pointerEvents="none"
          />
        )}
        {track?.dots.map((d) => {
          const stray = strays.has(d.id);
          const fill = stray ? "#d32f2f" : "#1c1a17";
          return d.kind === "dot" ? (
            <circle
              key={d.id}
              cx={d.x}
              cy={d.y}
              r={pxCap(3.2, 1.6)}
              fill={fill}
            />
          ) : (
            <rect
              key={d.id}
              x={d.x - pxCap(3.4, 1.7)}
              y={d.y - pxCap(3.4, 1.7)}
              width={pxCap(6.8, 3.4)}
              height={pxCap(6.8, 3.4)}
              transform={`rotate(45 ${d.x} ${d.y})`}
              fill="#fff"
              stroke={fill}
              strokeWidth={pxCap(1.6, 0.8)}
            />
          );
        })}
        {CITIES.map((c) => {
          const p = CITY_POS.get(c.name);
          if (!p) return null;
          const s = pxCap(8, 4);
          return (
            <g key={c.name}>
              <rect
                x={p[0] - s / 2}
                y={p[1] - s / 2}
                width={s}
                height={s}
                fill="#111"
              />
              <text
                x={p[0] + s * 0.9}
                y={p[1] + s * 0.5}
                fontSize={pxCap(12, 6)}
                className="city"
              >
                {c.name}
              </text>
            </g>
          );
        })}
        {focus.map((p, i) => (
          <circle
            key={`f${i}`}
            cx={p[0]}
            cy={p[1]}
            r={px(12)}
            fill="none"
            stroke="#e91e63"
            strokeWidth={px(3)}
            pointerEvents="none"
          />
        ))}
        {hoverPos && (
          <circle
            cx={hoverPos[0]}
            cy={hoverPos[1]}
            r={px(7)}
            fill="none"
            stroke="#ffb300"
            strokeWidth={px(2)}
            pointerEvents="none"
          />
        )}
      </svg>
      <div className="hint">
        {selected
          ? drawing
            ? `Drawing ${ROAD.get(selected)?.code}: click to add, Esc to finish`
            : `${ROAD.get(selected)?.name}: click a city or the map to start a line`
          : "Pick a railroad on the left to start drawing"}
        {` · placing ${tool === "dot" ? "dots" : "crossings"}`}
      </div>
    </div>
  );
}
