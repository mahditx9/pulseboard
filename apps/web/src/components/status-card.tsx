type StatusCardProps = {
  title: string;
  online: boolean;
};

export function StatusCard({
  title,
  online
}: StatusCardProps) {
  return (
    <section aria-label={title}>
      <h2>{title}</h2>

      <p>
        {online ? "Online" : "Offline"}
      </p>
    </section>
  );
}