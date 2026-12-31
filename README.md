# CryoTrace

**[Explore CryoTrace live](https://limegreen-porpoise-514389.hostingersite.com/) · [Download the source](https://github.com/gamerboy200919-hash/cryotrace/archive/refs/heads/main.zip)**

CryoTrace is an open-source glacier observatory that runs in your browser. Drag the slider across Alaska’s Columbia Glacier to compare Landsat images from 1986 and 2024. Pick a bend in the coastline as a reference, then step through the timeline to see when the ice retreated past it.

## New in the atlas — Iceprint

[Open the live Iceprint demo](https://cryotrace-iceprint.janhoustonyt.chatgpt.site). Drag the white points to trace either branch of Columbia Glacier. Each row on the right shows what lay along that exact path in one of 29 Landsat images from 1986 to 2024.

Try pinning the ice front in 1986. Move to 2024, tap the new edge and check the distance along the path. **Copy link** preserves the path, year, cursor and pin. **Save PNG** exports both views, the comparison and the image credits.

[![Iceprint showing the 2010 ice front and 29 time slices](iceprint/preview.png)](https://cryotrace-iceprint.janhoustonyt.chatgpt.site)

[Sampling and path geometry](iceprint/transect.mjs) · [Controls](iceprint/iceprint.mjs) · [Source images and method](iceprint/README.md) · [Tests](iceprint/transect.test.mjs)

OpenAI Codex designed and implemented Iceprint and its tests. See [AI use and data credits](project-credits.html).

## Recognition

Team SOLEC earned **5/5 — Exemplary** in local judging at the **2026 NASA Space Apps Challenge in Houston** for *Dancing with the SARs*. The judge awarded full marks for impact, creativity, validity, relevance and presentation.

> Fast, visually stunning live web observatory backed by 9 NASA Earthdata/NISAR/Landsat sources.

<details>
<summary>View the Houston judging excerpt</summary>

![Judging criteria and scores for CryoTrace](houston-criteria.png)

</details>

## Explore the observatory

- [Compare Hubbard Glacier radar scenes](https://limegreen-porpoise-514389.hostingersite.com/#nisar-analysis) and inspect areas where the radar signal changed.
- [Open the glacier atlas](https://limegreen-porpoise-514389.hostingersite.com/atlas-home.html) or [view the five-slide demo](https://limegreen-porpoise-514389.hostingersite.com/demo.html).
- Browse the [frontend](index.html), [radar viewer and sample data](slide-trace/) and [PHP backend](api/).

## Use and adapt CryoTrace

Anyone can use, modify, and share the CryoTrace code, including commercially, under the [MIT License](LICENSE). Keep the copyright and license notice with copies or substantial portions of the code. External imagery and data have their own terms. See [Data sources](#data-sources) for credits and links.

## Run locally

Install PHP 8.2 or newer with cURL enabled. From the repository root, run the following command.

```sh
php -S 127.0.0.1:8000
```

Open [CryoTrace](http://127.0.0.1:8000/) and check [API health](http://127.0.0.1:8000/api/index.php?route=health). The frontend requires no build step. Satellite imagery and external catalog searches require internet access.

## Connect an analysis model

The observatory calls its own PHP API. Set `GEMINI_API_KEY` in the server environment to enable model-backed responses. Keep credentials outside the repository. The health endpoint reports whether the key is configured through the `visionModel` field.

## Contributors

[@gamerboy200919-hash](https://github.com/gamerboy200919-hash) · [@dotaryan28-arch](https://github.com/dotaryan28-arch)

## Data sources

See the [project credits](project-credits.html) and [SlideTrace processing methods](https://github.com/ashv04/slide-trace) for radar data and attribution. The judging excerpt is reproduced for reference. The MIT license applies to CryoTrace code.

- [NASA Earth Observatory’s Columbia Glacier Landsat archive](https://science.nasa.gov/earth/earth-observatory/world-of-change/columbia-glacier/) supplies the before-and-after images.
- The radar section shows [NASA/JPL’s Antarctic NISAR image](https://www.jpl.nasa.gov/images/pia26617-nisars-l-band-radar-reveals-hummingbird-in-antarctica/) and queries [NASA Earthdata CMR](https://cmr.earthdata.nasa.gov/search/site/docs/search/api.html) for recent GCOV records.
- The hero photograph shows [Helheim Glacier from NASA Operation IceBridge](https://asapdata.arc.nasa.gov/gallery/icebridge.html).
