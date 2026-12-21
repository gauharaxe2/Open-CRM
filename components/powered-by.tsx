export function PoweredBy() {
  return (
    <p className="fixed right-3 bottom-3 z-50 text-xs text-[#a3a3a3]">
      <span className="inline-flex items-center gap-2 rounded-full border border-[#2c2c2c] bg-[#161616]/95 py-1 pr-1 pl-3 shadow-sm">
        Powered by:
        <a
          href="https://www.gauharaxe.org"
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full bg-[#e11d2e] px-2.5 py-1 font-semibold text-white hover:bg-[#ff3b45]"
        >
          Axe&apos;s Era Enterprises
        </a>
      </span>
    </p>
  );
}
