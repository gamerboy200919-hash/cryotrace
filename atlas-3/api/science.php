<?php
declare(strict_types=1);

function validNumber(mixed $value): bool {
    return (is_int($value) || is_float($value)) && is_finite((float)$value);
}

function traceFronts(array $data): array {
    $points = $data['points'] ?? null;
    if (!is_array($points) || count($points) < 2 || count($points) > 400) {
        throw new InvalidArgumentException('Provide 2–400 dated front positions.');
    }
    foreach ($points as $point) {
        $date = $point['date'] ?? '';
        if (!is_string($date) || !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date) ||
            !checkdate((int)substr($date, 5, 2), (int)substr($date, 8, 2), (int)substr($date, 0, 4)) ||
            !validNumber($point['lon'] ?? null) || abs($point['lon']) > 180 ||
            !validNumber($point['lat'] ?? null) || abs($point['lat']) > 90) {
            throw new InvalidArgumentException('Each point needs YYYY-MM-DD, a WGS84 longitude, and a WGS84 latitude.');
        }
    }
    usort($points, fn($a, $b) => strcmp($a['date'], $b['date']));
    $coordinates = array_map(fn($point) => [$point['lon'], $point['lat']], $points);
    $distance = static function (array $a, array $b): float {
        $h = sin(deg2rad($b['lat'] - $a['lat']) / 2) ** 2 +
             cos(deg2rad($a['lat'])) * cos(deg2rad($b['lat'])) * sin(deg2rad($b['lon'] - $a['lon']) / 2) ** 2;
        return 12742017.6 * asin(sqrt(max(0, min(1, $h))));
    };
    $features = [['type'=>'Feature', 'properties'=>['kind'=>'terminus positions linked in time'],
                  'geometry'=>['type'=>'LineString', 'coordinates'=>$coordinates]]];
    $intervals = [];
    foreach ($points as $index => $point) {
        if ($index > 0) {
            $previous = $points[$index - 1];
            if ($previous['date'] === $point['date']) {
                throw new InvalidArgumentException('Use one point per date.');
            }
            $intervals[] = ['from'=>$previous['date'], 'to'=>$point['date'], 'displacementMeters'=>$distance($previous,$point)];
        }
        $features[] = ['type'=>'Feature', 'properties'=>['date'=>$point['date']],
                       'geometry'=>['type'=>'Point', 'coordinates'=>$coordinates[$index]]];
    }
    return ['method'=>'Great-circle displacement of entered terminus positions',
            'firstToLastMeters'=>$distance($points[0],$points[count($points)-1]),
            'intervals'=>$intervals, 'geojson'=>['type'=>'FeatureCollection', 'features'=>$features],
            'limitations'=>'The trace connects observed front positions. Direction requires an upglacier reference. Displacement describes front position. Ice velocity and curved centerline distance require different measurements.'];
}

function projectionRows(array $data): array {
    $csv = $data['csv'] ?? null;
    if (!is_string($csv)) throw new InvalidArgumentException('Submit an OGGM results CSV.');
    $lines = preg_split('/\R/', trim(preg_replace('/^\xEF\xBB\xBF/', '', $csv)));
    $fields = ['year','length_m','area_m2','volume_m3','mean_thickness_m'];
    if (array_map('trim', str_getcsv(array_shift($lines), ',', '"', '')) !== $fields || count($lines) < 2 || count($lines) > 1000) {
        throw new InvalidArgumentException('Use an OGGM CSV with the five expected columns and 2–1,000 modeled years.');
    }
    $rows = [];
    $seen = [];
    foreach ($lines as $line) {
        $cells = array_map('trim', str_getcsv($line, ',', '"', ''));
        if (count($cells) !== 5) throw new InvalidArgumentException('Every row needs five columns.');
        $row = [];
        foreach ($fields as $index => $field) {
            $cell = $cells[$index];
            if ($index === 4 && $cell === '') {
                $row[$field] = null;
                continue;
            }
            if (!is_numeric($cell) || !is_finite((float)$cell) || (float)$cell < 0) {
                throw new InvalidArgumentException('Expected finite, nonnegative model values.');
            }
            $row[$field] = (float)$cell;
        }
        $year = $row['year'];
        if ($year !== floor($year) || $year < 1 || $year > 9999 || isset($seen[(int)$year])) {
            throw new InvalidArgumentException('Use one modeled row per whole calendar year.');
        }
        $seen[(int)$year] = true;
        if ($row['area_m2'] > 0) $row['mean_thickness_m'] = $row['volume_m3'] / $row['area_m2'];
        else $row['mean_thickness_m'] = null;
        $rows[] = $row;
    }
    usort($rows, fn($a, $b) => $a['year'] <=> $b['year']);
    return ['rows'=>$rows, 'method'=>'Imported OGGM diagnostics. Mean thickness equals volume divided by area where the area is positive.'];
}

function compareGrids(array $data): array {
    $width = $data['width'] ?? 0;
    $height = $data['height'] ?? 0;
    $pixel = $data['pixelSizeMeters'] ?? 0;
    if (!is_int($width) || !is_int($height) || $width < 1 || $height < 1 || $width * $height > 65536 ||
        !validNumber($pixel) || $pixel <= 0 || $pixel > 1000) {
        throw new InvalidArgumentException('Use a grid of up to 65,536 pixels and enter its projected pixel size in metres.');
    }
    $size = $width * $height;
    $bands = ['blue','green','red','nir','swir1','swir2','clear'];
    $frames = [$data['before'] ?? [], $data['after'] ?? []];
    foreach ($frames as $frame) foreach ($bands as $band) {
        $values = $frame[$band] ?? null;
        if (!is_array($values) || !array_is_list($values) || count($values) !== $size) {
            throw new InvalidArgumentException('Each date needs six reflectance bands and a clear-pixel QA mask at the same grid size.');
        }
        foreach ($values as $value) {
            if ($band === 'clear' ? !in_array($value,[0,1],true) :
                ($value !== null && (!validNumber($value) || $value < -0.2 || $value > 1.6))) {
                throw new InvalidArgumentException('Use physical reflectance values and 0 or 1 for clear QA.');
            }
        }
    }
    $ratio = fn($a,$b) => $a + $b > 0 ? ($a - $b) / ($a + $b) : -INF;
    $classify = static function ($frame,$i) use ($ratio,$bands) {
        if (!$frame['clear'][$i]) return null;
        foreach ($bands as $band) if ($frame[$band][$i] === null) return null;
        $green = $frame['green'][$i];
        $nir = $frame['nir'][$i];
        if ($green >= .1 && $ratio($green,$frame['swir1'][$i]) >= .4 && $nir >= .11) return 2;
        if ($nir < .15 && $ratio($green,$nir) > .12) return 1;
        return 0;
    };
    $masks = ['before'=>[], 'after'=>[], 'change'=>[]];
    $counts = ['clearOnBoth'=>0,'waterBefore'=>0,'waterAfter'=>0,'snowIceBefore'=>0,'snowIceAfter'=>0];
    for ($i=0; $i<$size; $i++) {
        $a = $classify($frames[0],$i); $b = $classify($frames[1],$i);
        $masks['before'][] = $a; $masks['after'][] = $b;
        $masks['change'][] = $a === null || $b === null ? null : 3*$a+$b;
        if ($a === null || $b === null) continue;
        $counts['clearOnBoth']++;
        $counts['waterBefore'] += (int)($a===1); $counts['waterAfter'] += (int)($b===1);
        $counts['snowIceBefore'] += (int)($a===2); $counts['snowIceAfter'] += (int)($b===2);
    }
    $area = $pixel ** 2 / 1e6;
    return ['method'=>'NDWI and NDSI threshold classification', 'width'=>$width, 'height'=>$height, 'pixelSizeMeters'=>$pixel,
            'masks'=>$masks, 'counts'=>$counts,
            'areaKm2'=>['waterChange'=>$area*($counts['waterAfter']-$counts['waterBefore']),
                        'snowIceChange'=>$area*($counts['snowIceAfter']-$counts['snowIceBefore'])],
            'limitations'=>'Screening estimates on paired clear pixels. Review terrain shadows, debris, turbidity and seasonal snow.'];
}
