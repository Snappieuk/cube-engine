// Things that happen once as they come into view: blocks rise in and headings wipe in.

/** Blocks marked .rev rise in, and headings wipe in, the first time they come into view. */
export function revealOnScroll() {
  // a clipped heading counts as hidden to the observer, so its parent is watched and the heading revealed with it
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in');
        for (const heading of entry.target.querySelectorAll(':scope > h2')) heading.classList.add('in');
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.2 },
  );
  const headingParents = [...document.querySelectorAll('h2')].map((heading) => heading.parentElement);
  for (const element of new Set([...document.querySelectorAll('.rev'), ...headingParents])) observer.observe(element);
}
