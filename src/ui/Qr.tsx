import { useMemo } from "react";
import { renderSVG } from "uqr";

export function Qr({ value, label }: { value: string; label: string }) {
  const src = useMemo(
    () =>
      `data:image/svg+xml;utf8,${encodeURIComponent(
        renderSVG(value, {
          border: 2,
          whiteColor: "#fffaf0",
          blackColor: "#2b1d10",
        }),
      )}`,
    [value],
  );
  return <img className="qr" src={src} alt={label} draggable={false} />;
}
