<?php
declare(strict_types=1);

function cryoRadarCatalog(array $site, int $year): array {
    return atlasCache('nisar-catalog-v1-'.$site['id'].'-'.$year,3600,static function() use ($site,$year) {
        $collections=['NISAR_L2_GCOV_V1'=>'Validated','NISAR_L2_GCOV_PROVISIONAL_V1'=>'Provisional'];
        if ($year===2025) $collections['NISAR_L2_GCOV_BETA_V1']='Beta';
        $scenes=[];
        $available=0;
        foreach ($collections as $collection=>$release) {
            $query=http_build_query([
                'short_name'=>$collection,'point'=>implode(',',$site['center']),'page_size'=>12,
                'temporal'=>sprintf('%d-01-01T00:00:00Z,%d-12-31T23:59:59Z',$year,$year),
                'sort_key[]'=>'-start_date',
            ]);
            try {
                $feed=atlasJSON('https://cmr.earthdata.nasa.gov/search/granules.json?'.$query,null,5);
                $entries=$feed['feed']['entry'] ?? null;
                if (!is_array($entries)) continue;
                $available++;
            } catch (Throwable) { continue; }
            foreach ($entries as $entry) {
                $id=$entry['id'] ?? '';
                $name=$entry['producer_granule_id'] ?? $entry['title'] ?? '';
                $start=$entry['time_start'] ?? '';
                if (!is_string($id) || !preg_match('/^G\d+-[A-Z0-9_-]+$/D',$id) ||
                    !is_string($name) || !is_string($start) || strtotime($start)===false) continue;
                preg_match('/^NISAR_L2_PR_GCOV_\d+_(\d+)_([AD])_(\d+)_/D',$name,$orbit);
                $footprint=[];
                foreach ($entry['polygons'][0] ?? [] as $ring) {
                    if (!is_string($ring)) continue;
                    $values=preg_split('/\s+/',trim($ring));
                    if (count($values)<8 || count($values)>500 || count($values)%2) continue;
                    $coordinates=[];
                    foreach (array_chunk($values,2) as [$lat,$lon]) {
                        if (!is_numeric($lat) || !is_numeric($lon) || abs((float)$lat)>90 || abs((float)$lon)>180) {
                            $coordinates=[];
                            break;
                        }
                        $coordinates[]=[(float)$lat,(float)$lon];
                    }
                    if ($coordinates) $footprint[]=$coordinates;
                }
                $preview=null;
                foreach ($entry['links'] ?? [] as $link) {
                    $url=$link['href'] ?? '';
                    if (is_string($url) && preg_match('~^https://nisar\.asf\.earthdatacloud\.nasa\.gov/BROWSE/[A-Za-z0-9_/-]+_LATLON_thumbnail\.png$~D',$url)) {
                        $preview=$url;
                        break;
                    }
                }
                $collectionId=$entry['collection_concept_id'] ?? '';
                $earthdata='https://search.earthdata.nasa.gov/search/granules?'.http_build_query(['p'=>$collectionId,'q'=>$name]);
                $scenes[$id]=[
                    'id'=>$id,'name'=>$name,'start'=>$start,'release'=>$release,'track'=>$orbit[1] ?? null,
                    'direction'=>match ($orbit[2] ?? '') {'A'=>'Ascending','D'=>'Descending',default=>null},
                    'frame'=>$orbit[3] ?? null,'footprint'=>$footprint,'preview'=>$preview,'earthdata'=>$earthdata,
                    'metadata'=>'https://cmr.earthdata.nasa.gov/search/concepts/'.$id.'.json',
                ];
            }
        }
        if (!$available) throw new RuntimeException('NASA Earthdata is unavailable.');
        $scenes=array_values($scenes);
        usort($scenes,static fn($a,$b)=>strcmp($b['start'],$a['start']));
        return ['scenes'=>array_slice($scenes,0,24),'partial'=>$available<count($collections)];
    });
}
