// The "Tr." mark from icon.svg as a PNG (home-screen icons must be PNG).
export function Glyph({ px }: { px: number }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0066FF",
        color: "#fff",
        fontSize: px * 0.42,
        letterSpacing: -px * 0.01,
      }}
    >
      Tr.
    </div>
  );
}
