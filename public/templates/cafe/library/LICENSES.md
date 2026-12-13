# Café backdrop library — sources & licences

Each `*.jpg` here is a 1800×1800 "table plate": a real scanned **CC0** surface texture (colour map) placed in
perspective with defocus, window light and a blurred café backdrop (`tools/cafe-plates/gen.py <out> 1800 <seed> <texture> <rot> <gain>`).

| Plate | Source texture (colour map) | Licence |
|---|---|---|
| walnut.jpg, walnut-grain.jpg | Wood060 | CC0 1.0 |
| travertine.jpg | Marble026 | CC0 1.0 |
| concrete.jpg | Concrete002 | CC0 1.0 |
| pine.jpg | Planks009 | CC0 1.0 |

Texture source: Hugging Face dataset `nyuuzyou/cc0-textures` (dataset card: `license: cc0-1.0`, "images from cc0-textures.com";
asset names follow the ambientCG convention). Provenance rests on the dataset card; confirm on the original publisher's page before release.

Honest limits: the surface is a real scan, but the café backdrop (bokeh, shelves, window light) is procedural, not a photograph of a real café.
No generation fee: `gen.py` runs locally in ~2 s.
