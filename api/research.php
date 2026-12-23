<?php
declare(strict_types=1);

const CRYO_THICKNESS = 'https://doi.org/10.5904/wgms-glathida-2020-10';
const CRYO_MASS = 'https://science.nasa.gov/climate-change/faq/whats-the-difference-between-glacier-or-ice-sheet-surface-mass-balance-and-total-mass-balance/';

function cryoText(mixed $value,int $length): string {
    if (!is_string($value)) return '';
    $plain=trim(preg_replace('/\s+/u',' ',html_entity_decode(strip_tags($value),ENT_QUOTES|ENT_HTML5,'UTF-8')) ?? '');
    return function_exists('mb_substr') ? mb_substr($plain,0,$length) : substr($plain,0,$length);
}
function cryoTopic(string $question): array {
    $topics=[
        ['/melt|ablat|mass balance|mass loss|losing ice|water equivalent/i','ablation surface mass balance melt rate'],
        ['/thick|bedrock|depth/i','ice thickness radar borehole'],
        ['/thin|elevation change/i','thinning elevation change'],
        ['/retreat|advance|terminus|front position/i','terminus retreat glacier length'],
        ['/calv/i','calving frontal ablation'],
        ['/velocity|speed|ice flow|surge/i','ice velocity glacier flow surge'],
        [CRYO_QUESTION_PATTERNS['future'],'glacier evolution future projection'],
        ['/area|outline|size/i','glacier extent area change'],
        ['/snow|albedo/i','snow cover albedo'],
    ];
    $matches=[];
    foreach ($topics as [$pattern,$words]) {
        if (preg_match($pattern,$question)) $matches[]=explode(' ',$words);
    }
    return array_values(array_unique(array_merge(...array_slice($matches,0,2))));
}

function cryoPublishedRates(array $site): array {
    $record=match ($site['id']) {
        'columbia'=>[
            'title'=>'USGS: Columbia Glacier surface mass balance, 1978 and 2010',
            'url'=>'https://pubs.usgs.gov/ds/676/pdf/ds676.pdf',
            'year'=>2012,
            'abstract'=>'O’Neel’s stake-based glacier-wide estimates for Alaska’s Columbia Glacier found a net summer surface balance of −2.4 m water equivalent in 2010. The annual surface balances were +0.15 ± 0.60 m water equivalent in 2010 and +0.02 ± 0.45 m water equivalent in 1978. These are historical net surface balances and exclude dynamic ice losses such as calving. They do not measure present-day melt or isolate snow melt from ice melt.',
        ],
        'perito-moreno'=>[
            'title'=>'Stucchi et al.: Perito Moreno Glacier ablation',
            'url'=>'https://doi.org/10.1016/j.coldregions.2026.104917',
            'year'=>2026,
            'abstract'=>'The study estimated downstream ablation of −16.4 m water equivalent per year in the analyzed reach, consistent with earlier stake measurements. The terminal area separately showed an average ice-thickness change of −2.7 m per year from 2015 to 2023. The first number is a downstream estimate of ablation, the second describes change in ice thickness. Neither figure represents a present-day glacier-wide daily melt rate.',
        ],
        'thwaites'=>[
            'title'=>'Davis et al.: Basal melting in eastern Thwaites Glacier’s grounding zone',
            'url'=>'https://doi.org/10.1038/s41586-022-05586-0',
            'year'=>2023,
            'abstract'=>'Borehole observations near the grounding zone of the Thwaites Eastern Ice Shelf revealed weak turbulence and suppressed basal melting despite the water being warmer than its local freezing point. This evidence is for the floating shelf near the grounding zone and concerns ocean-driven basal melt.',
        ],
        default=>null,
    };
    return $record===null ? [] : [$record];
}

function cryoResearch(array $site,string $question,array $topics): array {
    $aliases=match ($site['id']) {
        'aletsch'=>['aletsch','aletschgletscher'],
        'perito-moreno'=>['perito moreno'],
        'jakobshavn'=>['jakobshavn','sermeq kujalleq'],
        'breidamerkurjokull'=>['breiðamerkurjökull','breidamerkurjokull'],
        'fox'=>['fox glacier','te moeka o tuawe'],
        default=>[trim(preg_replace('/\s+glacier$/iu','',$site['name']))],
    };
    $name=explode(' / ',$site['name'])[0];
    $recent=preg_match('/latest|recent|currently|today|current year/i',$question)===1;
    preg_match_all('/\b(?:18|19|20)\d{2}\b/',$question,$years);
    $terms=implode(' ',array_slice(array_unique($years[0] ?? []),0,3));
    $search=$name.' '.$site['region'].' '.implode(' ',$topics).' '.$terms;
    return atlasCache('research-v2-'.hash('sha256',strtolower($search).'|'.(int)$recent),$recent?3600:43200,
        static function() use($search,$name,$aliases,$topics,$recent) {
        $short=array_slice(array_values(array_diff($topics,['glacier','change','surface','rate','ice','future'])),0,5);
        $qualified=$short ? ' AND ('.implode(' OR ',$short).')' : '';
        $place=implode(' OR ',array_map(static fn($alias)=>'TITLE_ABS:"'.$alias.'"',$aliases));
        $crossref=['query.bibliographic'=>$search,'query.title'=>$name,'filter'=>'type:journal-article',
            'rows'=>12,'select'=>'DOI,title,published,abstract'];
        $urls=[
            'crossref'=>'https://api.crossref.org/works?'.http_build_query($crossref),
            'europe'=>'https://www.ebi.ac.uk/europepmc/webservices/rest/search?'.http_build_query([
                'query'=>'('.$place.') AND (glacier OR glacial OR cryosphere OR "ice shelf")'.$qualified,
                'resultType'=>'core','format'=>'json','pageSize'=>12]),
        ];
        $multi=curl_multi_init();
        $handles=[];
        foreach ($urls as $name=>$url) {
            $h=curl_init($url);
            curl_setopt_array($h,[CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>3,CURLOPT_TIMEOUT=>7,
                CURLOPT_FOLLOWLOCATION=>false,CURLOPT_USERAGENT=>'CryoTrace Observatory/5.0',CURLOPT_MAXFILESIZE=>2000000]);
            curl_multi_add_handle($multi,$h);
            $handles[$name]=$h;
        }
        do {
            $status=curl_multi_exec($multi,$running);
            if ($running && $status===CURLM_OK && curl_multi_select($multi,.4)===-1) usleep(10000);
        } while ($running && $status===CURLM_OK);
        $decoded=[];
        foreach ($handles as $name=>$h) {
            if (curl_getinfo($h,CURLINFO_RESPONSE_CODE)===200) {
                $value=json_decode(curl_multi_getcontent($h),true);
                if (is_array($value)) $decoded[$name]=$value;
            }
            curl_multi_remove_handle($multi,$h);
        }
        curl_multi_close($multi);
        if (!$decoded) throw new RuntimeException('Research sources unavailable');
        $papers=[];
        $add=static function ($doi,$pmid,$title,$abstract,$year) use(&$papers,$aliases,$short,$recent) {
            $abstract=cryoText($abstract,2000);
            $title=cryoText($title,220);
            if ($title==='') return;
            $titleMatch=false;
            $textMatch=false;
            foreach ($aliases as $alias) {
                if (stripos($title,$alias)!==false) $titleMatch=true;
                if (stripos($abstract,$alias)!==false) $textMatch=true;
            }
            if (!$titleMatch && !$textMatch) return;
            $topicHits=0;
            foreach ($short as $word) {
                if (stripos($title.' '.$abstract,$word)!==false) $topicHits++;
            }
            if ($short && $topicHits===0) return;
            if (is_string($doi) && preg_match('~^10\.\d{4,9}/[^\s<>]+$~',$doi)) {
                $url='https://doi.org/'.$doi;
            } elseif (is_string($pmid) && ctype_digit($pmid)) {
                $url='https://europepmc.org/article/MED/'.$pmid;
            } else {
                return;
            }
            $year=(int)$year;
            $score=($titleMatch?8:0)+($abstract!==''?5:0)+$topicHits*3;
            if ($recent && $year>0) $score+=max(0,8-max(0,(int)gmdate('Y')-$year));
            $id=strtolower($url);
            if (!isset($papers[$id]) || $papers[$id]['score']<$score) {
                $papers[$id]=compact('title','abstract','year','url','score');
            }
        };
        foreach ($decoded['europe']['resultList']['result'] ?? [] as $paper) {
            $add($paper['doi'] ?? null,(string)($paper['pmid'] ?? ''),$paper['title'] ?? '',
                $paper['abstractText'] ?? '',$paper['pubYear'] ?? 0);
        }
        foreach ($decoded['crossref']['message']['items'] ?? [] as $paper) {
            $add($paper['DOI'] ?? null,null,$paper['title'][0] ?? '',$paper['abstract'] ?? '',
                $paper['published']['date-parts'][0][0] ?? 0);
        }
        usort($papers,static fn($a,$b)=>($b['score']<=>$a['score']) ?: ($b['year']<=>$a['year']));
        return ['papers'=>array_slice($papers,0,6)];
    });
}
function cryoThickness(array $site): array {
    $index=atlasCache('glathida-3.1.0-surveys-v1',2592000,static function() {
        $url='https://www.gtn-g.ch/database/glathida-3.1.0.zip';
        if(!class_exists('ZipArchive')) throw new RuntimeException('Thickness archive unavailable');
        $file=tempnam(sys_get_temp_dir(),'cryothick-');
        try {
            $out=fopen($file,'wb');
            $h=curl_init($url);
            curl_setopt_array($h,[CURLOPT_FILE=>$out,CURLOPT_CONNECTTIMEOUT=>4,CURLOPT_TIMEOUT=>12,
               CURLOPT_MAXFILESIZE=>35000000,CURLOPT_FOLLOWLOCATION=>false]);
            $ok=curl_exec($h);$code=curl_getinfo($h,CURLINFO_RESPONSE_CODE);fclose($out);
            if(!$ok || $code!==200) throw new RuntimeException('Thickness download unavailable');
            $zip=new ZipArchive();
            if($zip->open($file)!==true) throw new RuntimeException('Thickness archive unreadable');
            $stream=false;
            for($i=0;$i<$zip->numFiles;$i++) {
                $entry=$zip->getNameIndex($i);
                if(preg_match('~(^|/)(T|glacier)\.csv$~i',$entry)) {$stream=$zip->getStream($entry);break;}
            }
            if(!$stream) throw new RuntimeException('Survey table unavailable');
            $header=fgetcsv($stream,0,',','"','');
            $keys=array_flip(array_map(fn($x)=>strtolower(trim((string)$x)),$header ?: []));
            $sites=json_decode(file_get_contents(__DIR__.'/catalog.json'),true)['sites'];
            $clean=static fn($x)=>trim(preg_replace('/\b(?:glacier|great|isbr[eæ])\b/iu','',strtolower((string)$x)) ?? '');
            $matches=[];
            while(($row=fgetcsv($stream,0,',','"',''))!==false) {
                $value=static function(array $names) use($keys,$row) {foreach($names as $name) if(isset($keys[$name],$row[$keys[$name]]))return $row[$keys[$name]];return '';};
                $name=$value(['glacier_name','name','glac_name']);
                $mean=$value(['mean_thickness','mean_thickness_m','thickness_mean']);
                $max=$value(['max_thickness','maximum_thickness','max_thickness_m','thickness_max']);
                if($name==='' || (!is_numeric($mean)&&!is_numeric($max)))continue;
                $lon=$value(['lon','longitude','glacier_lon']);$lat=$value(['lat','latitude','glacier_lat']);
                foreach($sites as $site) {
                    if($clean(explode(' / ',$site['name'])[0])!==$clean($name)) continue;
                    if(is_numeric($lon)&&is_numeric($lat)&&hypot(($site['point'][0]-(float)$lon)*cos(deg2rad((float)$lat)),$site['point'][1]-(float)$lat)>.8)continue;
                    $matches[$site['id']][]=['date'=>$value(['survey_date','date','date_start']),'meanMeters'=>is_numeric($mean)&&(float)$mean>0?(float)$mean:null,
                       'maximumMeters'=>is_numeric($max)&&(float)$max>0?(float)$max:null,'reference'=>cryoText($value(['references','reference','source']),220)];
                }
            }
            fclose($stream);$zip->close();
            foreach($matches as &$list){usort($list,fn($a,$b)=>strcmp($b['date'],$a['date']));$list=array_slice($list,0,4);}unset($list);
            return ['sites'=>$matches];
        } finally { @unlink($file); }
    });
    $published=match($site['id']) {
        'aletsch'=>[['label'=>'ETH Zürich · Konkordiaplatz boreholes','url'=>'https://ethz.ch/content/dam/ethz/special-interest/baug/vaw/vaw-dam/documents/das-institut/mitteilungen/2010-2019/215.pdf',
            'text'=>'1990–1991 boreholes confirmed ice thicker than 800 m at some locations in Konkordiaplatz. This is a historical measurement of the confluence area.']],
        'thwaites'=>[['label'=>'British Antarctic Survey · Thwaites radar survey','url'=>'https://data.bas.ac.uk/full-record.php?id=GB%2FNERC%2FBAS%2FPDC%2F01520',
            'text'=>'The 2019–2020 airborne radar survey targeted ice thicker than 1,500 m, 70–180 km inland from the grounding line. This is the survey area, separate from the pin and the glacier-wide mean.']],
        'mendenhall'=>[['label'=>'NOAA Library · Mendenhall basin study','url'=>'https://repository.library.noaa.gov/view/noaa/63695/noaa_63695_DS1.pdf',
            'text'=>'The study estimated a maximum ice thickness of about 160 m along its basin-entrance transect. This value applies to that surveyed cross-section.']],
        'columbia'=>[['label'=>'USGS · Columbia Glacier ice thickness and bed topography','url'=>'https://doi.org/10.3189/2012JoG11J249',
            'text'=>'McNabb et al. (2012) compared measured Columbia Glacier thickness with a reconstruction using ice surface velocities. Thickness varies along the glacier.']],
        default=>[]
    };
    return ['surveys'=>$index['sites'][$site['id']] ?? [],'evidence'=>$published,'source'=>CRYO_THICKNESS,
       'note'=>'Published survey measurements. The reported mean or maximum applies to the surveyed area and date.'];
}

function cryoView(mixed $context,array $site): array {
    if(!is_array($context) || ($context['site'] ?? '')!==$site['id'])return [];
    $result=['panel'=>in_array($context['panel'] ?? '',['past','current','future','map'],true)?$context['panel']:'current'];
    $zoom=$context['mapZoom'] ?? null;
    if(is_numeric($zoom)&&(float)$zoom>=0&&(float)$zoom<=20)$result['mapZoom']=(float)$zoom;
    $point=$context['point'] ?? null;
    if(is_array($point) && count($point)===2 && is_numeric($point[0]) && is_numeric($point[1]) &&
        abs($point[0]-$site['point'][0])<=2 && abs($point[1]-$site['point'][1])<=2) {
        $result['point']=[round((float)$point[0],5),round((float)$point[1],5)];
    }
    if(preg_match('/^\d{4}-\d{2}-\d{2}$/D',(string)($context['sceneDate'] ?? '')))$result['sceneDate']=$context['sceneDate'];
    if(in_array($context['layer'] ?? '',['terrain','satellite','mask'],true))$result['layer']=$context['layer'];
    foreach(['before','after'] as $tag) {
        $mask=$context['masks'][$tag] ?? null;
        if(!is_array($mask)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',(string)($mask['date'] ?? '')))continue;
        $result['masks'][$tag]=['date'=>$mask['date']];
        foreach(['iceKm2','waterKm2','clearPercent','cropKm2'] as $metric) {
            if(is_numeric($mask[$metric] ?? null)&&(float)$mask[$metric]>=0&&(float)$mask[$metric]<=100)$result['masks'][$tag][$metric]=round((float)$mask[$metric],3);
        }
    }
    return $result;
}
