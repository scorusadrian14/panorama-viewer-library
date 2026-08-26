# PanoramaViewer.js

A tiny, dependency-free WebGL 360° panorama viewer. No CDN, no build tools,
no external libraries — just two files you drop into any project.

## Install (copy-paste, no package manager needed)

Copy these two files into your project (e.g. into a `lib/` or `js/` folder):

- `panorama-viewer.js`
- `panorama-viewer.css`

Then in your HTML `<head>` / before `</body>`:

```html
<link rel="stylesheet" href="panorama-viewer.css">
<script src="panorama-viewer.js"></script>
```

## Basic usage (auto-init — easiest)

Just add this markup anywhere on the page. The library scans the page once
it's ready and wires up every `.pano-viewer` it finds automatically:

```html
<div class="pano-viewer">
  <img class="pano-source" src="your-image.jpg" alt="360 panorama" style="display:none;">
</div>
```

That's it — no JS to write. The `<canvas>` and the "drag to look around" hint
are created automatically if you don't include them yourself.

Add as many `.pano-viewer` blocks as you like on one page; each is independent
(separate camera, zoom, drag state).

## Sizing

By default each viewer is 600×400px. Override per-instance:

```html
<div class="pano-viewer" style="width:800px;height:500px;">
  <img class="pano-source" src="your-image.jpg" alt="360 panorama" style="display:none;">
</div>
```

Or target a specific one with your own CSS class/ID and set width/height there.

## Manual init (optional — for more control)

If you want to initialize an element yourself (e.g. it's added to the page
dynamically after load, or you want custom options):

```html
<div id="myPano">
  <img class="pano-source" src="your-image.jpg" alt="360 panorama" style="display:none;">
</div>

<script src="panorama-viewer.js"></script>
<script>
  const instance = PanoramaViewer.init(document.getElementById('myPano'), {
    fov: 75,        // initial zoom level (field of view, in degrees)
    minFov: 20,      // how far the user can zoom in
    maxFov: 100,      // how far the user can zoom out
    showHint: true,   // show/hide the "drag to look around" text
    hintText: 'Drag to explore'
  });

  // Later, if you remove this panorama from the page:
  instance.destroy();
</script>
```

`PanoramaViewer.init()` also accepts a CSS selector string or a NodeList, and
returns an array of instances in that case:

```js
const instances = PanoramaViewer.init('.my-custom-panorama-class');
```

To skip auto-init entirely and initialize everything manually yourself, set
this **before** `panorama-viewer.js` loads:

```html
<script>window.PANORAMA_VIEWER_NO_AUTOINIT = true;</script>
<script src="panorama-viewer.js"></script>
```

## Instance API

Each call to `PanoramaViewer.init()` on a single element returns an object with:

| Method              | Description                                  |
|---------------------|-----------------------------------------------|
| `.setYaw(degrees)`  | Programmatically set the horizontal look angle |
| `.setPitch(degrees)`| Programmatically set the vertical look angle   |
| `.setFov(degrees)`  | Programmatically set the zoom level            |
| `.destroy()`        | Removes listeners and stops rendering          |

## Image requirements

The source image must be an **equirectangular panorama** (2:1 aspect ratio —
e.g. 4096×2048, 8192×4096). This is the standard format panorama/360 cameras
and stitching software export. For the sharpest rendering (mipmapping),
power-of-2 dimensions are recommended (2048, 4096, 8192, etc.) — non-power-of-2
images still work, just slightly less crisp when zoomed out.

## Why self-hosted / no CDN?

This library has zero external dependencies by design — nothing to fetch from
a third-party domain, so it can't be broken by a network/firewall blocking
some external CDN. Just serve these files from your own server like any other
static asset.

## Reusing across multiple projects

Since it's just two static files with no build step, reuse is as simple as
copying `panorama-viewer.js` and `panorama-viewer.css` into each new project.
If you want a more formal setup later (versioning, npm, etc.), these files
could be published as an npm package or hosted on your own private server/CDN
— but for most use cases, copy-paste is genuinely fine.
