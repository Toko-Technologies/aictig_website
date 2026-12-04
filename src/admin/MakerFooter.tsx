/**
 * Who made the dashboard, on the one screen where it belongs.
 *
 * The sign-in page is the only page anyone sees before the dashboard becomes
 * AICTiG's own. Everything past sign-in carries AICTiG's name and nothing
 * else, so the authorship sits here, small, once. The only other mention is
 * Settings → About this software (pages/AboutPage.tsx), for an administrator
 * who goes looking. The public website carries no maker credit at all.
 */
export default function MakerFooter({ className = '' }: { className?: string }) {
  return (
    <footer className={`text-center text-[11px] leading-relaxed text-neutral-400 ${className}`}>
      <p className="tabular-nums">{new Date().getFullYear()}</p>
      <p className="mt-1.5">Secure, Fast and Reliable Software</p>
      <p>
        Developed by <span className="text-neutral-500">Toko Technologies</span> (a division of Toko Academy Ltd)
      </p>
      <p>Made in Nigeria</p>
    </footer>
  );
}
