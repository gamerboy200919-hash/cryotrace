<?php
declare(strict_types=1);

const CRYO_OGGM = 'https://raw.githubusercontent.com/OGGM/oggm-standard-projections-csv-files/main/1.6.3/w5e5/per_glacier_spinup/common_running_2100';
const CRYO_FLOW = 'https://its-live.jpl.nasa.gov/';
const CRYO_GLIMS = 'https://www.glims.org/geoserver/ows';

function atlasGet(string $address, ?array $body=null, int $timeout=8): string {
    $h = curl_init($address);
    curl_setopt_array($h,[CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>4,CURLOPT_TIMEOUT=>$timeout,
        CURLOPT_FOLLOWLOCATION=>false,CURLOPT_USERAGENT=>'CryoTrace Observatory/3.0']);
    if ($body !== null) {
        curl_setopt($h,CURLOPT_POST,true);
        curl_setopt($h,CURLOPT_POSTFIELDS,json_encode($body,JSON_THROW_ON_ERROR));
        curl_setopt($h,CURLOPT_HTTPHEADER,['Content-Type: application/json']);
    }
    $value=curl_exec($h);
    $status=curl_getinfo($h,CURLINFO_RESPONSE_CODE);
    if (!is_string($value) || $status<200 || $status>=300 || strlen($value)>9_000_000) throw new RuntimeException('Source unavailable');
    return $value;
}
function atlasJSON(string $url, ?array $body=null, int $timeout=8): array {
    return json_decode(atlasGet($url,$body,$timeout),true,128,JSON_THROW_ON_ERROR);
}
function atlasCache(string $id, int $ttl, callable $call): array {
    $file = sys_get_temp_dir().'/cryo-atlas-'.hash('sha256',__DIR__.'|'.$id).'.json';
    $prev = is_file($file) ? json_decode(file_get_contents($file) ?: '',true) : null;
    if (is_array($prev) && filemtime($file)>time()-$ttl) return $prev;
    try {
        $result = $call();
        $result['checkedAt'] = gmdate(DATE_ATOM);
        file_put_contents($file,json_encode($result,JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR),LOCK_EX);
        return $result;
    } catch (Throwable) {
        return is_array($prev) ? $prev + ['stale'=>true] : ['unavailable'=>true];
    }
}
function atlasStac(string $url, string $collection, array $point, string $range, int $limit=12): array {
    $query = ['collections'=>[$collection], 'intersects'=>['type'=>'Point','coordinates'=>$point],
              'datetime'=>$range,'limit'=>$limit,'sortby'=>[['field'=>'properties.datetime','direction'=>'desc']]];
    try { return atlasJSON($url,$query,6)['features'] ?? []; }
    catch (Throwable) { unset($query['sortby']); return atlasJSON($url,$query,6)['features'] ?? []; }
}
function atlasDate(array $item): string {
    $meta=$item['properties'] ?? [];
    return $meta['datetime'] ?? $meta['end_datetime'] ?? $meta['start_datetime'] ?? '';
}
function atlasOptical(array $site): array {
    $end=gmdate('Y-m-d\T23:59:59\Z');
    $recent=gmdate('Y-m-d\T00:00:00\Z',strtotime('-240 days'));
    $url='https://earth-search.aws.element84.com/v1/search';
    $select=static function (array $items): ?array {
        usort($items,fn($a,$b)=>strcmp(atlasDate($b),atlasDate($a)));
        $best=null;
        foreach ($items as $item) {
            $props=$item['properties'] ?? [];
            $cloud=$props['eo:cloud_cover'] ?? null;
            $assets=[]; $calibration=[];
            foreach (['red','green','blue','nir','swir16','scl','thumbnail','visual'] as $name) {
                $href=$item['assets'][$name]['href'] ?? '';
                if (is_string($href) && preg_match('~^https://(?:[a-z0-9.-]+\.)?amazonaws\.com/|^https://sentinel-cogs\.s3\.[a-z0-9-]+\.amazonaws\.com/~i',$href)) $assets[$name]=$href;
            }
            foreach ($assets as $name=>$_) {
                $band=$item['assets'][$name]['raster:bands'][0] ?? [];
                if (isset($band['scale']) || isset($band['offset'])) {
                    $calibration[$name]=array_intersect_key($band,['scale'=>1,'offset'=>1]);
                }
            }
            if (!isset($assets['green'],$assets['red'],$assets['blue'])) continue;
            $entry=['date'=>atlasDate($item),'cloud'=>$cloud,'assets'=>$assets,'id'=>$item['id'] ?? '',
                    'sensor'=>'Sentinel-2 L2A','calibration'=>$calibration,'epsg'=>$props['proj:epsg'] ?? null,
                    'source'=>'https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/'.rawurlencode($item['id'] ?? '')];
            if ($best===null || (is_numeric($cloud) && (float)$cloud < (float)($best['cloud'] ?? 100))) $best=$entry;
            if (is_numeric($cloud) && (float)$cloud<=30) return $entry;
        }
        return $best;
    };
    $after=$select(atlasStac($url,'sentinel-2-l2a',$site['point'],$recent.'/'.$end,25));
    $hemisphere=$site['point'][1] >= 0;
    $past=$hemisphere ? '2018-05-01T00:00:00Z/2018-10-31T23:59:59Z' : '2018-10-01T00:00:00Z/2019-04-30T23:59:59Z';
    try {$before=$select(atlasStac($url,'sentinel-2-l2a',$site['point'],$past,25));}
    catch (Throwable) {$before=null;}
    return ['before'=>$before,'after'=>$after,'source'=>'https://github.com/Element84/earth-search',
            'note'=>'Tile-wide cloud estimates. Snow, shadows, surface melt and illumination can vary between dates.'];
}
function atlasFlow(array $site): array {
    $to=gmdate('Y-m-d\T23:59:59\Z');
    $from=gmdate('Y-m-d\T00:00:00\Z',strtotime('-3 years'));
    $items=atlasStac('https://stac.itslive.cloud/search','itslive-granules',$site['point'],$from.'/'.$to,5);
    $out=[];
    foreach ($items as $item) {
        $stamp=atlasDate($item);
        if ($stamp==='') continue;
        $id=(string)($item['id'] ?? '');
        $meta=$item['properties'] ?? [];
        $asset=null;
        foreach ($item['assets'] ?? [] as $value) {
            if (str_ends_with($value['href'] ?? '', '.nc') && str_starts_with($value['href'],'https://')) {$asset=$value['href'];break;}
        }
        $out[]=['id'=>$id,'date'=>$stamp,'start'=>$meta['start_datetime'] ?? null,
                'end'=>$meta['end_datetime'] ?? null,'download'=>$asset];
    }
    usort($out,fn($a,$b)=>strcmp($b['date'],$a['date']));
    return ['records'=>$out,'source'=>CRYO_FLOW,'note'=>'Dated surface-velocity products. A scene pair describes a past measurement interval.'];
}
function atlasGlims(array $site): array {
    $service=atlasCache('glims-service',86400,static function () {
        $doc=simplexml_load_string(atlasGet(CRYO_GLIMS.'?service=WFS&request=GetCapabilities&version=2.0.0',null,6),SimpleXMLElement::class,LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
        if (!$doc) throw new RuntimeException('Inventory service unavailable');
        $names=[];
        foreach ($doc->xpath('//*[local-name()="FeatureType"]/*[local-name()="Name"]') ?: [] as $layer) {
            $name=(string)$layer;
            if (preg_match('/glacier|outline/i',$name) && !preg_match('/point|line|center|debris/i',$name)) $names[]=$name;
        }
        if (!$names) throw new RuntimeException('No inventory layer');
        usort($names,fn($a,$b)=>(int)str_contains(strtolower($b),'current')<=>(int)str_contains(strtolower($a),'current'));
        return ['layer'=>$names[0]];
    });
    if (empty($service['layer'])) throw new RuntimeException('Inventory layer unavailable');
    [$x,$y]=$site['point'];
    $query=http_build_query(['service'=>'WFS','request'=>'GetFeature','version'=>'2.0.0',
      'typeNames'=>$service['layer'],'outputFormat'=>'application/json','srsName'=>'CRS:84','count'=>100,
      'bbox'=>implode(',',[$x-.055,$y-.055,$x+.055,$y+.055,'urn:ogc:def:crs:OGC:1.3:CRS84'])]);
    $result=atlasJSON(CRYO_GLIMS.'?'.$query,null,7);
    $needle=strtolower(explode(' / ',$site['name'])[0]);
    $base=static fn($name)=>trim(preg_replace('/\b(?:glacier|great)\b/i','',strtolower((string)$name)));
    $matches=[];
    foreach ($result['features'] ?? [] as $feature) {
        $p=array_change_key_case($feature['properties'] ?? [], CASE_LOWER);
        $name=$p['glac_name'] ?? $p['glacier_name'] ?? $p['glacname'] ?? $p['name'] ?? '';
        if ($base($name)!==$base($needle)) continue;
        $area=$p['area'] ?? $p['area_km2'] ?? null;
        if (!is_numeric($area) || (float)$area<=0) continue;
        $matches[]=['km2'=>(float)$area,'name'=>$name,'date'=>$p['src_date'] ?? $p['anlys_time'] ?? null,'id'=>$p['glac_id'] ?? null];
    }
    usort($matches,fn($a,$b)=>strcmp((string)$b['date'],(string)$a['date']));
    return ['measurement'=>$matches[0] ?? null,'source'=>'https://www.glims.org/glacierdata/',
            'note'=>'GLIMS inventory records carry observation dates and describe the mapped outline.'];
}
function atlasRgi(array $site): array {
    $source='https://cluster.klima.uni-bremen.de/~oggm/rgi/RGI2000-v7.0-G-global-attributes.csv';
    $citation='https://nsidc.org/data/nsidc-0770/versions/7';
    if (!$site['rgi']) return ['measurement'=>null,'source'=>$citation,'note'=>'RGI is a land-glacier inventory and excludes the parent ice sheet.'];
    $index=atlasCache('rgi7-index',2592000,static function() use($source) {
        $all=json_decode(file_get_contents(__DIR__.'/catalog.json'),true)['sites'];
        $file=tmpfile();
        if (!$file) throw new RuntimeException('Temporary file unavailable');
        $curl=curl_init($source);
        curl_setopt_array($curl,[CURLOPT_FILE=>$file,CURLOPT_CONNECTTIMEOUT=>5,CURLOPT_TIMEOUT=>24,
          CURLOPT_MAXFILESIZE=>90_000_000,CURLOPT_ENCODING=>'',CURLOPT_FOLLOWLOCATION=>false]);
        if (!curl_exec($curl) || curl_getinfo($curl,CURLINFO_RESPONSE_CODE)!==200) {
            fclose($file); throw new RuntimeException('Inventory mirror unavailable');
        }
        rewind($file);
        $header=fgetcsv($file,0,',','"','');
        if (!$header) {fclose($file);throw new RuntimeException('Inventory CSV unavailable');}
        $head=array_flip(array_map(fn($v)=>strtolower(trim((string)$v)),$header));
        $columns=[
            'lon'=>$head['cenlon'] ?? $head['longitude'] ?? null,
            'lat'=>$head['cenlat'] ?? $head['latitude'] ?? null,
            'name'=>$head['glac_name'] ?? $head['name'] ?? null,
            'area'=>$head['area_km2'] ?? $head['area'] ?? null,
            'date'=>$head['src_date'] ?? $head['bgn_date'] ?? null,
            'id'=>$head['rgi_id'] ?? null
        ];
        if ($columns['lon']===null || $columns['lat']===null || $columns['area']===null || $columns['id']===null) {
            fclose($file); throw new RuntimeException('Inventory column mismatch');
        }
        $closest=[];
        $clean=static fn($name)=>trim(preg_replace('/\b(?:glacier|great)\b/i','',strtolower((string)$name)));
        while (($row=fgetcsv($file,0,',','"',''))!==false) {
            if (!is_numeric($row[$columns['lon']] ?? null) || !is_numeric($row[$columns['lat']] ?? null) || !is_numeric($row[$columns['area']] ?? null)) continue;
            $lon=(float)$row[$columns['lon']];$lat=(float)$row[$columns['lat']];
            $name=$columns['name']===null?'':($row[$columns['name']] ?? '');
            $id=$row[$columns['id']] ?? '';
            foreach ($all as $monitor) {
                if (!$monitor['rgi']) continue;
                [$x,$y]=$monitor['point'];
                if (abs($y-$lat)>.4 || abs($x-$lon)>1) continue;
                $distance=hypot(($lon-$x)*cos(deg2rad($y)),$lat-$y)*111;
                $named=$name!=='' && $clean($name)===$clean(explode(' / ',$monitor['name'])[0]);
                if ($named ? $distance>40 : $distance>3.5 || ($name!=='' && strtolower($name)!=='nan')) continue;
                $score=$distance+($named?0:100);
                if ($score>=($closest[$monitor['id']]['score'] ?? INF)) continue;
                $closest[$monitor['id']]=['score'=>$score,'named'=>$named,'distanceKm'=>round($distance,1),
                    'name'=>$name,'km2'=>(float)$row[$columns['area']],
                    'date'=>$columns['date']===null?null:($row[$columns['date']] ?? null),'id'=>$id];
            }
        }
        fclose($file);
        return ['matches'=>$closest];
    });
    $match=$index['matches'][$site['id']] ?? null;
    return ['measurement'=>$match,'inventory'=>'RGI 7.0','source'=>$citation,
        'note'=>$match && !$match['named'] ? 'Nearest unnamed mapped outline. Confirm the outline ID before treating it as the named glacier. The inventory targets approximately 2000.' :
            'Dated inventory outline. RGI targets approximately 2000, with actual image dates varying by glacier.'];
}

function atlasArea(array $site): array {
    try {
        $observed=atlasGlims($site);
        if (!empty($observed['measurement'])) return $observed + ['inventory'=>'GLIMS'];
    } catch (Throwable) {}
    return atlasRgi($site);
}
function atlasNews(array $site): array {
    $query=rawurlencode('"'.explode(' / ',$site['name'])[0].'" when:365d');
    $url='https://news.google.com/rss/search?q='.$query.'&hl=en-US&gl=US&ceid=US:en';
    $xml=simplexml_load_string(atlasGet($url,null,7),SimpleXMLElement::class,LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
    if (!$xml) throw new RuntimeException('News feed unavailable');
    $items=[];
    foreach ($xml->channel->item ?? [] as $record) {
        $link=(string)$record->link;
        $stamp=strtotime((string)$record->pubDate);
        if (!str_starts_with($link,'https://news.google.com/') || !$stamp || $stamp<strtotime('-365 days')) continue;
        $items[]=['title'=>(string)$record->title,'url'=>$link,'date'=>gmdate('Y-m-d',$stamp),'publisher'=>(string)$record->source];
        if (count($items)>=5) break;
    }
    return ['items'=>$items,'source'=>$url];
}
function atlasProjection(array $site,string $scenario): array {
    if (!$site['rgi']) return ['scope'=>'ice-sheet outlet','source'=>'https://its-live.jpl.nasa.gov/',
        'note'=>'This outlet drains an ice sheet. The regional OGGM mountain-glacier ensemble does not provide an individual forecast for this outlet.'];
    $path='/volume/CMIP6/2100/RGI'.$site['rgi'].'/'.$scenario.'.csv';
    $csv=atlasGet(CRYO_OGGM.$path,null,8);
    $lines=preg_split('/\R/',trim($csv));
    array_shift($lines);
    $yearly=[];
    foreach ($lines as $line) {
        $data=str_getcsv($line,',','"','');
        if (!is_numeric($data[0] ?? null)) continue;
        $year=(int)array_shift($data);
        foreach ($data as $column=>$value) if (is_numeric($value) && (float)$value>=0) $yearly[$year][$column]=(float)$value;
    }
    if (empty($yearly[2020]) || empty($yearly[2100])) throw new RuntimeException('No common model periods');
    $models=array_intersect_key(array_filter($yearly[2020],fn($v)=>$v>0),$yearly[2100]);
    if (!$models) throw new RuntimeException('No common ensemble members');
    $series=[];
    foreach ($yearly as $year=>$values) {
        if ($year<2020 || $year>2100 || $year%5!==0) continue;
        $ratios=array_map(fn($key)=>isset($values[$key]) ? 100*$values[$key]/$models[$key] : null,array_keys($models));
        $ratios=array_values(array_filter($ratios,fn($v)=>$v!==null));
        if ($ratios) $series[]=[$year,round(array_sum($ratios)/count($ratios),2)];
    }
    return ['scope'=>'RGI region '.$site['rgi'],'scenario'=>$scenario,'series'=>$series,'models'=>count($models),
        'source'=>'https://github.com/OGGM/oggm-standard-projections-csv-files/blob/main/1.6.3/w5e5/per_glacier_spinup/common_running_2100'.$path,
        'note'=>'Regional modeled ice volume, as a percent of 2020. Mean across available climate models.'];
}
function atlasData(array $site,string $type,string $scenario='ssp245'): array {
    $ttl=['optical'=>21600,'flow'=>3600,'area'=>86400,'news'=>3600,'future'=>86400][$type];
    $key=($type==='future' ? ($site['rgi'] ?? 'outlet').':'.$scenario : $site['id']).':'.$type.':v3';
    return atlasCache($key,$ttl,fn()=>match($type) {
        'optical'=>atlasOptical($site),'flow'=>atlasFlow($site),'area'=>atlasArea($site),'news'=>atlasNews($site),
        'future'=>atlasProjection($site,$scenario)
    });
}
