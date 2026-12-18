import { h } from "preact"

export const Footer = (opts) => {
  const links = Object.entries(opts?.links ?? {})
  const email = opts?.email

  return ({ displayClass }) =>
    h("footer", { class: displayClass ?? "" }, [
      opts?.message ? h("p", { class: "footer-message" }, opts.message) : null,
      h("ul", null, [
        ...links.map(([text, href]) => h("li", null, h("a", { href, target: "_blank" }, text))),
        email ? h("li", null, h("a", { href: `mailto:${email}` }, email)) : null,
      ]),
    ])
}
