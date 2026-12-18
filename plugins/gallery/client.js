;(() => {
  // Quartz lists this script once per plugin category; run it once.
  if (window.galleryReady) return
  window.galleryReady = true

  const calm = matchMedia("(prefers-reduced-motion: reduce)")
  const photosIn = (root) => {
    const list = root.querySelector("[data-photos]")
    return list ? JSON.parse(list.dataset.photos) : []
  }

  const make = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...children)
    return node
  }

  const captionOf = (photo) =>
    make(
      "figcaption",
      {},
      make("span", { className: "photo-artist", textContent: photo.artist }),
      make("span", { className: "photo-place", textContent: photo.place }),
    )

  const imageOf = (photo, sizes) =>
    make("img", {
      alt: photo.alt,
      width: photo.w,
      height: photo.h,
      decoding: "async",
      sizes,
      srcset: photo.srcset,
      src: photo.src,
    })

  // Photo page: the artists and venues in the sidebar, shortest name first, after the hero's
  // artist. Pointing at an artist picks out their photos, pointing at a photo lights up its
  // artist, and a click on an artist scrolls to the photo. The venues are plain text.
  function listFeatured() {
    document.querySelector(".featured")?.remove()
    const grid = document.querySelector(".photos")
    const sidebar = document.querySelector(".left.sidebar")
    if (!grid || !sidebar) return
    const entries = new Map()
    for (const figure of grid.children) {
      const artist = figure.querySelector(".photo-artist").textContent.replace(/ \(.*\)$/, "")
      if (!entries.has(artist)) entries.set(artist, [])
      entries.get(artist).push(figure)
    }
    const on = (node, start, end, change) => {
      for (const type of start) node.addEventListener(type, () => change(true))
      for (const type of end) node.addEventListener(type, () => change(false))
    }
    const [hero, ...rest] = entries
    rest.sort(([a], [b]) => a.length - b.length)
    const nameOf = ([artist, figures]) => {
      const name = make("button", { type: "button", textContent: artist })
      on(name, ["mouseenter", "focus"], ["mouseleave", "blur"], (active) => {
        grid.classList.toggle("is-picking", active)
        for (const figure of figures) figure.classList.toggle("is-picked", active)
      })
      name.addEventListener("click", () =>
        figures[0].scrollIntoView({
          block: "center",
          behavior: calm.matches ? "instant" : "smooth",
        }),
      )
      for (const figure of figures) {
        on(figure, ["mouseenter", "focusin"], ["mouseleave", "focusout"], (active) =>
          name.classList.toggle("is-active", active),
        )
      }
      return name
    }
    // "Elsewhere (The Hall) / Brooklyn, NY" is Elsewhere, and "Half Moon x Boiler Room" is Half Moon.
    const places = [...grid.querySelectorAll(".photo-place")].map((place) =>
      place.textContent.split(" / ")[0].replace(/ (\(|x ).*$/, ""),
    )
    const venues = [...new Set(places)].sort((a, b) => a.length - b.length)
    const section = (title, names) => {
      const items = names.map((name) => make("li", {}, name))
      return make("section", {}, make("h2", { textContent: title }), make("ul", {}, ...items))
    }
    sidebar.append(
      make(
        "div",
        { className: "featured" },
        section("Featured artists", [hero, ...rest].map(nameOf)),
        section("Featured venues", venues),
      ),
    )
  }

  // About: a different set of photos on each visit, one per artist.
  function pickRandom() {
    const column = document.querySelector(".photo-column:not([data-ready])")
    if (!column) return
    const photos = photosIn(document)
    let seen = []
    try {
      seen = JSON.parse(sessionStorage.getItem("photos") ?? "[]")
    } catch {
      // Storage is blocked: any photos will do.
    }
    const pool = photos.map((_, i) => i).filter((i) => !seen.includes(i))
    const picks = []
    while (picks.length < column.children.length && pool.length) {
      const [index] = pool.splice(Math.floor(Math.random() * pool.length), 1)
      if (!picks.some((i) => photos[i].artist === photos[index].artist)) picks.push(index)
    }
    try {
      sessionStorage.setItem("photos", JSON.stringify(picks))
    } catch {}

    column.dataset.ready = ""
    picks.forEach((index, i) => {
      const photo = photos[index]
      const button = make("button", { type: "button", className: "photo-open" })
      button.dataset.photo = index
      button.setAttribute("aria-label", `Enlarge photo: ${photo.artist}. ${photo.alt}`)
      button.append(imageOf(photo, "(min-width: 1000px) 448px, 100vw"))
      column.children[i].replaceChildren(button)
    })
  }

  // Tells screen readers which page is the current one, once the menu's script has listed the pages.
  let menu
  function markCurrent() {
    const pages = document.querySelector(".explorer-content")
    menu?.disconnect()
    if (!pages) return
    const mark = () => pages.querySelector("a.active")?.setAttribute("aria-current", "page")
    menu = new MutationObserver(mark)
    menu.observe(pages, { childList: true, subtree: true })
    mark()
  }

  // Photos below the first screen fade in once they are in view and loaded.
  let observer
  function fadeIn() {
    observer?.disconnect()
    if (calm.matches) return
    observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue
          observer.unobserve(target)
          const show = () => target.classList.add("is-shown")
          const img = target.querySelector("img")
          if (img.complete) show()
          else ["load", "error"].forEach((e) => img.addEventListener(e, show, { once: true }))
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    )
    for (const figure of document.querySelectorAll(".photos .photo:not(.is-shown)")) {
      if (figure.getBoundingClientRect().top < innerHeight) continue
      figure.classList.add("will-fade")
      observer.observe(figure)
    }
  }

  // Full-screen viewer: the photos sit side by side in a strip that swipes and scrolls.
  const icon = (d) =>
    `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="${d}"/></svg>`
  let viewer

  function openViewer(start) {
    const photos = photosIn(document)
    viewer?.remove()
    const strip = make("div", { className: "viewer-strip", tabIndex: 0 })
    const count = make("span", { className: "viewer-count" })
    count.setAttribute("aria-live", "polite")
    const button = (name, label, path) => {
      const b = make("button", {
        type: "button",
        className: `viewer-${name}`,
        innerHTML: icon(path),
      })
      b.setAttribute("aria-label", label)
      return b
    }
    const close = button("close", "Close", "M5 5l14 14M19 5L5 19")
    const prev = button("prev", "Previous photo", "M15 4l-8 8 8 8")
    const next = button("next", "Next photo", "M9 4l8 8-8 8")

    const slides = photos.map((photo) => {
      const img = imageOf(photo, "100vw")
      img.removeAttribute("src")
      img.removeAttribute("srcset")
      return make("figure", {}, img, captionOf(photo))
    })
    const load = (i) => {
      const img = slides[i]?.querySelector("img")
      if (!img || img.srcset) return
      img.srcset = photos[i].srcset
      img.src = photos[i].src
    }

    let current = -1
    let target = start // where the arrows have got to, ahead of a scroll still under way
    let settled
    const update = () => {
      clearTimeout(settled)
      settled = setTimeout(() => (target = current), 150)
      const i = Math.round(strip.scrollLeft / strip.clientWidth)
      if (i === current || !slides[i]) return
      current = i
      count.textContent = `${i + 1} / ${photos.length}`
      prev.disabled = i === 0
      next.disabled = i === photos.length - 1
      ;[i, i + 1, i - 1].forEach(load)
    }
    const go = (i, behavior = calm.matches ? "instant" : "smooth") => {
      target = Math.min(Math.max(i, 0), photos.length - 1)
      strip.scrollTo({ left: target * strip.clientWidth, behavior })
    }

    viewer = make("dialog", { className: "viewer" }, strip, count, prev, next, close)
    viewer.setAttribute("aria-label", "Photos")
    strip.append(...slides)
    strip.addEventListener("scroll", update, { passive: true })
    prev.addEventListener("click", () => go(target - 1))
    next.addEventListener("click", () => go(target + 1))
    viewer.addEventListener("click", (e) => {
      if (close.contains(e.target) || !e.target.closest("img, figcaption, button")) viewer.close()
    })
    viewer.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!step && e.key !== "Escape") return
      e.preventDefault()
      if (step) go(target + step)
      else viewer.close()
    })
    viewer.addEventListener("close", () => viewer.remove())
    new ResizeObserver(() => go(Math.max(current, 0), "instant")).observe(strip)

    document.body.append(viewer)
    viewer.showModal()
    strip.focus()
    go(start, "instant")
    update()
  }

  document.addEventListener("click", (e) => {
    const button = e.target.closest?.(".photo-open")
    if (button) openViewer(Number(button.dataset.photo))
  })

  const setUp = () => {
    listFeatured()
    markCurrent()
    pickRandom()
    fadeIn()
  }
  document.addEventListener("nav", () => {
    if (viewer?.open) viewer.close()
    setUp()
  })
  setUp()
})()
