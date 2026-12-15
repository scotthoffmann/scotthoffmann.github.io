import { h } from "preact"

export const Footer = (opts) => {
  const links = Object.entries(opts?.links ?? {})

  return ({ displayClass }) =>
    h("footer", { class: displayClass ?? "" }, [
      opts?.message ? h("p", { class: "footer-message" }, opts.message) : null,
      h(
        "ul",
        null,
        links.map(([text, href]) => h("li", null, h("a", { href }, text))),
      ),
    ])
}
