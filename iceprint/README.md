# Iceprint

Run `python3 -m http.server 4173` from the repository root and visit [Iceprint](http://localhost:4173/iceprint/). The viewer uses static files and works without PHP, API credentials or internet access. Run the tests with `node --test iceprint/transect.test.mjs` on Node 20 or newer.

## What a row means

1. Four points define a path in the 720 × 480 image. The default path bends up Columbia Glacier’s main branch. You can also follow the west branch or cut across the fjord.
2. The viewer samples 720 equally spaced positions along the path, including both endpoints. It reads the nearest image pixel at each position and repeats the operation for each observation.
3. The resulting strips run from A on the left to B on the right. Each row represents one observation. Years without a scene have no row. A sharp jump between rows can span several years.
4. Tap a feature in the image to project it onto the nearest part of the path. The orange cursor marks that position in both views. The white diamond holds one earlier selection while you move the cursor.

The 5 km scale bar spans about 82 image pixels. For a path of length L pixels and two positions expressed as fractions of its length, separation in kilometres is approximately `abs(f2 - f1) × L × 5 / 82`. The direction refers to A or B. Editing the path clears the pin because the distance axis changes.

The viewer assumes matching framing across the published plates. Labels, seasonal snow, icebergs, clouds, sensor differences and small alignment errors all affect interpretation. A change in colour alone cannot establish terminus displacement. Check the full image before marking a front.

## Image provenance

The 29 JPEGs in [scenes](scenes/) are the 720 × 480 false-colour plates published in [NASA Earth Observatory’s World of Change series for Columbia Glacier](https://science.nasa.gov/earth/earth-observatory/world-of-change/columbia-glacier/). NASA images by Jesse Allen and Robert Simmon using USGS Landsat data. The original filenames in [archive.mjs](archive.mjs) match the archive. To inspect a NASA original, append the filename and `?w=720&h=480&fit=clip` to `https://assets.science.nasa.gov/dynamicimage/assets/science/esd/eo/woc/images/columbia_glacier/`.

The viewer uses these images locally so the canvas can read their pixels and export a PNG. See [NASA’s media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) for image use. The repository’s MIT license covers the code.
