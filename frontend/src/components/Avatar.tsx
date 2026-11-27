export default function Avatar({
  name = "U",
}: {
  name?: string;
}) {
  return (
    <div
      style={{
        width: 34,
        height: 34,
        borderRadius: "50%",
        background: "#eef4ff",
        color: "#3538cd",
        display: "grid",
        placeItems: "center",
        fontWeight: 750,
        fontSize: 13,
      }}
    >
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}
