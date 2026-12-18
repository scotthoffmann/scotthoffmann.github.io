import fs from "node:fs/promises"
import path from "node:path"
import { h } from "preact"
import { readPhotos } from "../gallery/index.js"

const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;")

// The bare domain has no page of its own. This forwards it to one, with the site's name as the
// title, so that a shared link to the domain shows the name and not the name of that page.
// It also writes robots.txt, and describes Scott and the photos to search engines (schema.org).
export const Home = ({ page, description, image, person }) => ({
  name: "Home",

  externalResources(ctx) {
    const { pageTitle: name, baseUrl } = ctx.cfg.configuration
    const site = `https://${baseUrl}`
    const scott = { "@type": "Person", "@id": `${site}/#person`, name, url: site, ...person }
    const photos = readPhotos(ctx).map((photo) => ({
      "@type": "ImageObject",
      contentUrl: new URL(photo.src, `${site}/`).href,
      name: photo.artist,
      description: photo.alt,
      contentLocation: { "@type": "Place", name: photo.place },
      creator: { "@id": scott["@id"] },
      creditText: name,
      copyrightNotice: `© ${name}`,
    }))
    const describe = (fileData) => {
      const url = `${site}/${fileData.slug}`
      const classes = fileData.frontmatter?.cssclasses ?? []
      if (classes.includes("about")) return { "@type": "ProfilePage", url, mainEntity: scott }
      if (classes.includes("gallery"))
        return { "@type": "ImageGallery", url, name, author: scott, image: photos }
    }
    return {
      additionalHead: [
        (fileData) => {
          const data = describe(fileData)
          if (!data) return null
          const json = JSON.stringify({ "@context": "https://schema.org", ...data })
          return h("script", {
            type: "application/ld+json",
            dangerouslySetInnerHTML: { __html: json.replace(/</g, "\\u003c") },
          })
        },
      ],
    }
  },

  async *emit(ctx) {
    const { pageTitle, baseUrl } = ctx.cfg.configuration
    const title = escapeHtml(pageTitle)
    const summary = escapeHtml(description)
    const files = {
      "robots.txt": `User-agent: *\nAllow: /\n\nSitemap: https://${baseUrl}/sitemap.xml\n`,
      "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<meta name="description" content="${summary}">
<meta property="og:site_name" content="${title}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${summary}">
<meta property="og:type" content="website">
<meta property="og:url" content="https://${baseUrl}/">
<meta property="og:image" content="https://${baseUrl}/${image}">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="./${page}">
<script>location.replace("./${page}" + location.hash)</script>
<meta http-equiv="refresh" content="0; url=./${page}">
</head>
<body><a href="./${page}">${title}</a></body>
</html>
`,
    }
    await fs.mkdir(ctx.argv.output, { recursive: true })
    for (const [name, content] of Object.entries(files)) {
      const file = path.join(ctx.argv.output, name)
      await fs.writeFile(file, content)
      yield file
    }
  },
})

export default Home
