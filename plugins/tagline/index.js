import { h } from "preact"

// The sidebar menu is built by a script, so without one (some search engines and AI tools) these
// plain links lead to the pages.
export const Tagline = (opts) => () => [
  h("p", { class: "tagline" }, opts?.message),
  h(
    "noscript",
    null,
    h(
      "nav",
      null,
      Object.entries(opts?.pages ?? {}).map(([name, href]) => h("a", { href }, `${name} `)),
    ),
  ),
]
