# CryoTrace

CryoTrace is a browser-based glacier observatory. Use the Landsat comparison slider and timeline to see how Alaska’s Columbia Glacier changed between 1986 and 2024.

## Run locally

Download the repository as a ZIP, extract it, and open `index.html` in your browser. An internet connection is needed for satellite imagery and the NASA Earthdata catalog search.

For model development, serve the folder over HTTP. If you have Python installed, run `python -m http.server 8000` in the project folder and open `http://localhost:8000`.

## Connect an analysis model

Open **Analysis → Model settings**, enter your model endpoint, and select **Run analysis**. The demo works without an endpoint. See [Model-Integration.txt](Model-Integration.txt) for the request and response fields, CORS setup, and a JSON export you can use as a request fixture.

## Data sources

- [NASA Earth Observatory’s Columbia Glacier Landsat archive](https://science.nasa.gov/earth/earth-observatory/world-of-change/columbia-glacier/) supplies the before-and-after images.
- The radar section shows [NASA/JPL’s Antarctic NISAR image](https://www.jpl.nasa.gov/images/pia26617-nisars-l-band-radar-reveals-hummingbird-in-antarctica/) and queries [NASA Earthdata CMR](https://cmr.earthdata.nasa.gov/search/site/docs/search/api.html) for recent GCOV records.
- The hero photograph shows [Helheim Glacier from NASA Operation IceBridge](https://asapdata.arc.nasa.gov/gallery/icebridge.html).
