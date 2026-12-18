import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

// The photo page lists the photos: each image embed is followed by its caption line,
// written as "Artist / Venue (Room) / City, State".
const PHOTO_PAGE = "Photo.md"
const WIDTHS = [480, 800, 1200, 1800]
const QUALITY = 80
const HERO = "Mall Grab" // opens the photo page at full width
const COLUMN = 3 // photos in the column on About
const SIZES = {
  large: "(min-width: 1200px) 896px, (min-width: 801px) calc(100vw - 22rem), 100vw",
  small: "(min-width: 1200px) 440px, (min-width: 801px) calc(50vw - 11rem), 100vw",
}

const client = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "client.js"),
  "utf8",
)

const resized = (file, width) => file.replace(/\.webp$/, `-${width}.webp`)

// Width and height from the header of a lossy WebP file.
function dimensions(file) {
  const b = fs.readFileSync(file).subarray(0, 30)
  if (b.toString("latin1", 12, 16) !== "VP8 ") throw new Error(`Not a lossy WebP file: ${file}`)
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
}

// The artist's name without the crew or label in brackets, as the sidebar shows it.
const shortName = (photo) => photo.artist.replace(/ \(.*\)$/, "")

// The hero, then the shortest artist name first. Names of the same length keep the order the page lists
// them in, except that an artist's second photo waits until the others have had their first.
export function readPhotos(ctx) {
  const dir = ctx.argv.directory
  const source = fs.readFileSync(path.join(dir, PHOTO_PAGE), "utf8")
  const photos = [...source.matchAll(/!\[\[([^|\]]+\.webp)\|([^\]]*)\]\]\s*\n\s*\n([^\n]+)/g)].map(
    ([, name, alt, caption]) => {
      const file = ctx.allFiles.find((f) => path.basename(f) === name)
      if (!file) throw new Error(`Photo not found: ${name}`)
      const [w, h] = dimensions(path.join(dir, file))
      const [artist, ...place] = caption.trim().split(" / ")
      const src = `./${file}`
      const srcset = [...WIDTHS.map((n) => `${resized(src, n)} ${n}w`), `${src} ${w}w`].join(", ")
      return { file, src, srcset, w, h, alt, artist, place: place.join(" / ") }
    },
  )
  const turn = new Map(
    photos.map((photo, i) => [
      photo,
      photos.slice(0, i).filter((earlier) => earlier.artist === photo.artist).length,
    ]),
  )
  return photos.sort(
    (a, b) =>
      (b.artist === HERO) - (a.artist === HERO) ||
      shortName(a).length - shortName(b).length ||
      turn.get(a) - turn.get(b),
  )
}

const el = (tagName, properties = {}, children = []) => ({
  type: "element",
  tagName,
  properties,
  children,
})
const text = (value) => ({ type: "text", value })
const hasClass = (node, name) => [node.properties?.className ?? []].flat().includes(name)
const contains = (node, tag) =>
  node.tagName === tag || (node.children ?? []).some((child) => contains(child, tag))

const image = (photo, size, first) =>
  el("img", {
    src: resized(photo.src, 1200),
    srcSet: photo.srcset,
    sizes: SIZES[size],
    width: photo.w,
    height: photo.h,
    alt: photo.alt,
    decoding: "async",
    ...(first ? { fetchPriority: "high" } : { loading: "lazy" }),
  })

const caption = (photo) =>
  el("figcaption", {}, [
    el("span", { className: ["photo-artist"] }, [text(photo.artist)]),
    el("span", { className: ["photo-place"] }, [text(photo.place)]),
  ])

const figure = (photo, index, size) =>
  el("figure", { className: ["photo", `photo-${size}`] }, [
    el(
      "button",
      {
        type: "button",
        className: ["photo-open"],
        "data-photo": String(index),
        "aria-label": `Enlarge photo: ${photo.alt}`,
      },
      [image(photo, size, index === 0)],
    ),
    caption(photo),
  ])

const listOf = (photos) =>
  JSON.stringify(
    photos.map(({ src, srcset, w, h, alt, artist, place }) => ({
      src,
      srcset,
      w,
      h,
      alt,
      artist,
      place,
    })),
  )

// The element whose children are the page's blocks.
function blocksOf(root) {
  let node = root
  while (node.children?.filter((c) => c.type === "element").length === 1) {
    node = node.children.find((c) => c.type === "element")
  }
  return node
}

// The hero at full width, then two side by side. A last photo without a partner is also full width.
function layOut(root, photos) {
  const parent = blocksOf(root)
  const start = parent.children.findIndex((c) => contains(c, "img"))
  const count = parent.children.slice(start).filter((c) => contains(c, "img")).length
  if (count !== photos.length) {
    throw new Error(`${PHOTO_PAGE}: ${count} photos but ${photos.length} captions`)
  }
  const size = (i) => (i === 0 || (i % 2 === 1 && i === photos.length - 1) ? "large" : "small")
  parent.children.splice(
    start,
    parent.children.length - start,
    el(
      "div",
      { className: ["photos"], "data-photos": listOf(photos) },
      photos.map((photo, i) => figure(photo, i, size(i))),
    ),
  )
}

// About: the text beside a column of photos, which the script picks at random on each visit.
function addRandomPhotos(root, photos) {
  const parent = blocksOf(root)
  parent.children = [
    el("div", { className: ["about-columns"] }, [
      el("div", {}, parent.children),
      el(
        "div",
        { className: ["photo-column"], "data-photos": listOf(photos) },
        Array.from({ length: COLUMN }, () => el("div", { className: ["photo-frame"] })),
      ),
    ]),
  ]
}

export const Gallery = () => ({
  name: "Gallery",

  renderTransforms(ctx) {
    const photos = readPhotos(ctx)
    return {
      after: [
        (root, _slug, { fileData }) => {
          const classes = fileData.frontmatter?.cssclasses ?? []
          if (classes.includes("gallery")) layOut(root, photos)
          if (classes.includes("about")) addRandomPhotos(root, photos)
        },
      ],
    }
  },

  externalResources() {
    return { js: [{ script: client, loadTime: "afterDOMReady", contentType: "inline" }] }
  },

  async *emit(ctx) {
    for (const { file } of readPhotos(ctx)) {
      const from = path.join(ctx.argv.directory, file)
      const to = path.join(ctx.argv.output, file)
      fs.mkdirSync(path.dirname(to), { recursive: true })
      yield* await Promise.all(
        WIDTHS.map(async (width) => {
          const out = resized(to, width)
          await sharp(from).resize(width).webp({ quality: QUALITY, effort: 5 }).toFile(out)
          return out
        }),
      )
    }
  },
})
