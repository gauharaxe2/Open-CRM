export function BrandLogo({ size = 140 }: { size?: number }) {
  return (
    // The mark is a local file, so a plain image avoids the image optimizer.
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/logo.png" alt="AI CRM SPACE" width={size} height={size} className="shrink-0 drop-shadow-[0_0_12px_rgba(225,29,46,0.55)]" />
  );
}
