# CryoTrace

**[Explore CryoTrace live](https://limegreen-porpoise-514389.hostingersite.com/) · [Download the source](https://github.com/gamerboy200919-hash/cryotrace/archive/refs/heads/main.zip)**

CryoTrace is an open-source glacier observatory that runs in your browser. Drag the slider across Alaska’s Columbia Glacier to compare Landsat images from 1986 and 2024. Pick a bend in the coastline as a reference, then step through the timeline to see when the ice retreated past it.

## Recognition

According to the CryoTrace team, the project received both local and global recognition from NASA for its exemplary work and beautifully designed interface.

## Use and adapt CryoTrace

Anyone can use, modify, and share the CryoTrace code, including commercially, under the [MIT License](LICENSE). Keep the copyright and license notice with copies or substantial portions of the code. External imagery and data have their own terms. See [Data sources](#data-sources) for credits and links.

## Run locally

Download the repository as a ZIP, extract it, and open `index.html` in your browser. An internet connection is needed for satellite imagery and the NASA Earthdata catalog search.

For model development, serve the folder over HTTP. If you have Python installed, run `python -m http.server 8000` in the project folder and open `http://localhost:8000`.

## Connect an analysis model

Open **Analysis → Model settings**, enter your model endpoint, and select **Run analysis**. The demo works without an endpoint. See [Model-Integration.txt](Model-Integration.txt) for the request and response fields, CORS setup, and a JSON export you can use as a request fixture.

## Data sources

- [NASA Earth Observatory’s Columbia Glacier Landsat archive](https://science.nasa.gov/earth/earth-observatory/world-of-change/columbia-glacier/) supplies the before-and-after images.
- The radar section shows [NASA/JPL’s Antarctic NISAR image](https://www.jpl.nasa.gov/images/pia26617-nisars-l-band-radar-reveals-hummingbird-in-antarctica/) and queries [NASA Earthdata CMR](https://cmr.earthdata.nasa.gov/search/site/docs/search/api.html) for recent GCOV records.
- The hero photograph shows [Helheim Glacier from NASA Operation IceBridge](https://asapdata.arc.nasa.gov/gallery/icebridge.html).
