<?php
declare(strict_types=1);
require __DIR__.'/science.php';
require __DIR__.'/data.php';
require __DIR__.'/research.php';
require __DIR__.'/questions.php';
require __DIR__.'/radar-catalog.php';
require __DIR__.'/advisor.php';
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function reply(array $value, int $status = 200): never {
    http_response_code($status);
    echo json_encode($value, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR);
    exit;
}
function upstream(string $url, ?array $body = null, array $headers = [], int $timeout = 7): string {
    $curl = curl_init($url);
    curl_setopt_array($curl, [CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>4,
                              CURLOPT_TIMEOUT=>$timeout,CURLOPT_FOLLOWLOCATION=>false]);
    if ($body !== null) {
        curl_setopt($curl,CURLOPT_POST,true);
        curl_setopt($curl,CURLOPT_POSTFIELDS,json_encode($body,JSON_THROW_ON_ERROR));
        $headers[] = 'Content-Type: application/json';
    }
    if ($headers) curl_setopt($curl,CURLOPT_HTTPHEADER,$headers);
    $result = curl_exec($curl);
    $status = curl_getinfo($curl,CURLINFO_RESPONSE_CODE);
    if (!is_string($result) || $status < 200 || $status >= 300 || strlen($result) > 4_000_000) {
        throw new RuntimeException('Upstream service unavailable.', $status);
    }
    return $result;
}
function scenes(array $site): array {
    $titles = [];
    $available = 0;
    foreach (['NISAR_L2_GCOV_V1','NISAR_L2_GCOV_PROVISIONAL_V1'] as $collection) {
        $query = http_build_query(['short_name'=>$collection,'point'=>implode(',',$site['point']),'page_size'=>5])
                 .'&sort_key%5B%5D=-start_date';
        try {
            $feed = json_decode(upstream('https://cmr.earthdata.nasa.gov/search/granules.json?'.$query,null,[],5),true);
            $entries = $feed['feed']['entry'] ?? null;
            if (!is_array($entries)) continue;
            $available++;
            foreach ($entries as $entry) {
                $id = $entry['id'] ?? '';
                $date = $entry['time_start'] ?? '';
                if (!is_string($id) || !preg_match('/^G\d+-[\w-]+$/D',$id) || !is_string($date) || strtotime($date) === false) continue;
                $title = (string)($entry['producer_granule_id'] ?? $entry['title'] ?? $id);
                $titles[$title] ??= ['id'=>$id,'title'=>$title,'date'=>$date,
                    'release'=>str_contains($collection,'PROVISIONAL') ? 'Provisional' : 'Validated',
                    'url'=>'https://cmr.earthdata.nasa.gov/search/concepts/'.$id.'.json'];
            }
        } catch (Throwable) {}
    }
    if ($available === 0) return ['error'=>"NASA's radar catalog is temporarily unavailable."];
    $list = array_values($titles);
    usort($list,fn($a,$b) => strcmp($b['date'],$a['date']));
    return ['scenes'=>array_slice($list,0,5),'partial'=>$available < 2];
}
function papers(string $question): array {
    if (!preg_match('/literature|paper|research studies|journal|doi/i',$question)) return [];
    try {
        $query = http_build_query(['query.bibliographic'=>'glacier '.substr($question,0,260),
                                    'filter'=>'type:journal-article','select'=>'DOI,title','rows'=>4]);
        $data = json_decode(upstream('https://api.crossref.org/works?'.$query,null,[],4),true);
        $sources = [];
        foreach (($data['message']['items'] ?? []) as $paper) {
            $doi = $paper['DOI'] ?? '';
            $title = $paper['title'][0] ?? '';
            if ($title && preg_match('~^10\.\d{4,9}/.{1,200}$~D',$doi)) {
                $sources[] = ['label'=>$title,'url'=>'https://doi.org/'.str_replace('%2F','/',rawurlencode($doi))];
            }
        }
        return $sources;
    } catch (Throwable) { return []; }
}
function checkModelRequest(): void {
    $site = strtolower($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '');
    if (in_array($site,['cross-site','same-site'],true)) {
        reply(['error'=>'Open Cryo AI on the CryoTrace website.'],403);
    }
    $type = strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE'] ?? '',2)[0]));
    if ($type !== 'application/json') reply(['error'=>'Send application/json.'],415);
}
function checkModelFields(array $data,array $allowed): void {
    if (array_diff_key($data,array_fill_keys($allowed,true))) {
        throw new InvalidArgumentException('The request contains unsupported fields.');
    }
}
function glacierAnalysis(array $data, array $catalog, string $key): array {
    $question = is_string($data['question'] ?? null) ? trim($data['question']) : '';
    $beforeYear = $data['before']['year'] ?? null;
    $afterYear = $data['after']['year'] ?? null;
    $before = is_int($beforeYear) ? ($catalog['archive'][$beforeYear] ?? null) : null;
    $after = is_int($afterYear) ? ($catalog['archive'][$afterYear] ?? null) : null;
    if (!$question || strlen($question)>4000 || !$before || !$after || $before['date'] >= $after['date'] ||
        ($data['glacier']['id'] ?? null) !== 'columbia-alaska') {
        throw new InvalidArgumentException('Choose an ordered Columbia archive scene pair and enter a question.');
    }
    $primary = [['label'=>'NASA Landsat archive','url'=>$catalog['nasa']]];
    $literature = papers($question);
    $sources = array_merge($primary,$literature);
    $guide = null;
    foreach ($catalog['topics'] as [$regex,$title,$answer,$url]) {
        if (preg_match('~'.str_replace('~','\\~',$regex).'~i',$question)) {
            $guide = $answer;
            if ($url !== $catalog['nasa']) $sources[] = ['label'=>$title,'url'=>$url];
            break;
        }
    }
    $reason = $key ? 'Cryo AI could not complete the request.' : 'Cryo AI is currently unavailable.';
    if ($key) {
        try {
            $contents = [];
            $history = $data['history'] ?? [];
            foreach (array_slice(is_array($history) ? $history : [],-6) as $turn) {
                if (!in_array($turn['role'] ?? '',['assistant','user'],true) || !is_string($turn['text'] ?? null)) continue;
                $contents[] = ['role'=>$turn['role']==='assistant' ? 'model' : 'user',
                               'parts'=>[['text'=>substr($turn['text'],0,3000)]]];
            }
            $parts = [['text'=>$question]];
            $imageParts = [];
            foreach ([$before,$after] as $scene) {
                try {
                    $bytes = upstream($scene['url'],null,[],4);
                    if (!str_starts_with($bytes,"\xFF\xD8") || strlen($bytes)>1_000_000) break;
                    $imageParts[] = ['text'=>'Landsat image from '.$scene['date']];
                    $imageParts[] = ['inlineData'=>['mimeType'=>'image/jpeg','data'=>base64_encode($bytes)]];
                } catch (Throwable) { break; }
            }
            $vision = count($imageParts) === 4;
            $contents[] = ['role'=>'user','parts'=>$vision ? array_merge($parts,$imageParts) : $parts];
            $notes = implode("\n",array_map(fn($topic) => $topic[1].' — '.$topic[2],$catalog['topics']));
            $instruction = "Answer as Cryo AI in about 150 words. Identify yourself as Cryo AI. Separate observations, published facts and hypotheses. Never invent numerical measurements, coordinates, masks, forecasts, citations, or model runs. Paper metadata alone cannot support claims about findings. The selected dates are ".$before['date']." and ".$after['date'].". ".($vision ? 'Two NASA browse images are attached.' : 'You have archive metadata only.')." Background notes:\n".$notes."\nPaper metadata: ".json_encode($literature);
            [$answer,$failure] = cryoGenerate($key,$instruction,$contents);
            if ($answer!==null) return ['mode'=>'Cryo AI','generated'=>true,'summary'=>$answer,
                'limitations'=>$vision ? 'Qualitative interpretation of NASA browse imagery. Measurements require georeferenced inputs.' : 'Archive context only. The image pair was unavailable.',
                'sources'=>$sources];
        } catch (Throwable) {}
    }
    return ['mode'=>'Generation unavailable','generated'=>false,'summary'=>$reason,
            'sources'=>$sources];
}
function allowChat(): bool {
    $minute = (int)floor(time()/60);
    $path = sys_get_temp_dir().'/cryotrace-'.hash('sha256',__DIR__).'.quota';
    $file = fopen($path,'c+');
    if (!$file) return false;
    try {
        if (!flock($file,LOCK_EX)) return false;
        $state = json_decode(stream_get_contents($file),true);
        if (($state['minute'] ?? -1) !== $minute) $state = ['minute'=>$minute,'count'=>0,'ips'=>[]];
        $ip = hash('sha256',$_SERVER['REMOTE_ADDR'] ?? '');
        if ($state['count'] >= 30 || ($state['ips'][$ip] ?? 0) >= 10) return false;
        $state['count']++;
        $state['ips'][$ip] = ($state['ips'][$ip] ?? 0) + 1;
        rewind($file); ftruncate($file,0); fwrite($file,json_encode($state)); fflush($file);
        return true;
    } finally { fclose($file); }
}

$route = $_GET['route'] ?? '';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$key = getenv('GEMINI_API_KEY') ?: '';
$privateConfig = dirname(realpath($_SERVER['DOCUMENT_ROOT'] ?? '') ?: dirname(__DIR__)).'/cryotrace-config.php';
if (!$key && is_file($privateConfig)) $key = (string)require $privateConfig;
if ($route === 'health' && $method === 'GET') {
    reply(['status'=>'ok','release'=>'cryotrace-repair-2','visionModel'=>$key!=='','tracing'=>true,'projectionImport'=>true]);
}
try {
    $catalog = json_decode(file_get_contents(__DIR__.'/catalog.json'),true,512,JSON_THROW_ON_ERROR);
    if ($route==='radar-catalog' && $method==='GET') {
        $year=$_GET['year'] ?? gmdate('Y');
        if (!is_string($year) || !preg_match('/^\d{4}$/D',$year) || (int)$year<2025 || (int)$year>(int)gmdate('Y')) {
            reply(['error'=>'Choose a NISAR mission year.'],400);
        }
        $radarSites=json_decode(file_get_contents(__DIR__.'/../slide-trace/data/sites.json'),true,512,JSON_THROW_ON_ERROR);
        foreach ($radarSites['sites'] as $site) {
            if (($site['status'] ?? '')==='fixture' || $site['id']!==($_GET['site'] ?? '')) continue;
            $result=cryoRadarCatalog($site,(int)$year);
            if (!empty($result['unavailable'])) reply(['error'=>'NASA Earthdata is temporarily unavailable.'],502);
            reply(['site'=>$site['name'],'center'=>$site['center'],'year'=>(int)$year]+$result);
        }
        reply(['error'=>'Choose a listed NISAR location.'],404);
    }
    if ($route === 'sites' && $method === 'GET') reply(['sites'=>$catalog['sites'],'projects'=>CRYO_MODELS]);
    if (in_array($route,['optical','flow','area','news','future','thickness','chat','popular'],true)) {
        $selected=null;
        $siteId=$_GET['site'] ?? 'columbia';
        foreach ($catalog['sites'] as $item) if ($item['id']===$siteId) {$selected=$item; break;}
        if (!$selected) reply(['error'=>'Select a glacier from the atlas.'],404);
        if ($route==='chat') {
            if ($method!=='POST') reply(['error'=>'Use POST.'],405);
            checkModelRequest();
            $chatBody=file_get_contents('php://input',false,null,0,25001);
            if (!is_string($chatBody) || strlen($chatBody)>25000) reply(['error'=>'Request exceeds size limit.'],413);
            $message=json_decode($chatBody,true,64,JSON_THROW_ON_ERROR);
            if (!is_array($message)) reply(['error'=>'Expected an object.'],400);
            checkModelFields($message,['question','history','view','research']);
            if (!allowChat()) reply(['error'=>'Too many questions. Try again in a minute.'],429);
            $answer=cryoAdvice($message,$selected,$key);
            if ($answer['generated']) {
                $answer['popular']=cryoPopularQuestions($selected['id'],cryoQuestionTopic($message['question']));
            }
            reply($answer);
        }
        if ($method!=='GET') reply(['error'=>'Use GET.'],405);
        if ($route==='popular') reply(cryoPopularQuestions($selected['id']));
        $scenario=$_GET['scenario'] ?? 'ssp245';
        if (!in_array($scenario,['ssp126','ssp245','ssp585'],true)) reply(['error'=>'Choose a listed scenario.'],400);
        if ($route==='thickness') reply(cryoThickness($selected));
        reply(atlasData($selected,$route,$scenario));
    }
    if ($route === 'scenes' && $method === 'GET') {
        foreach ($catalog['sites'] as $site) {
            if ($site['id'] !== ($_GET['site'] ?? null)) continue;
            $result = scenes($site);
            reply($result,isset($result['error']) ? 502 : 200);
        }
        reply(['error'=>'Choose a listed glacier.'],404);
    }
    $limits = ['trace'=>64000,'projection'=>1100000,'segment'=>12000000,'analyze'=>24000];
    if (!isset($limits[$route])) reply(['error'=>'Route not found.'],404);
    if ($method !== 'POST') reply(['error'=>'Use POST.'],405);
    if ($route === 'analyze') checkModelRequest();
    elseif (!str_starts_with(strtolower($_SERVER['CONTENT_TYPE'] ?? ''),'application/json')) reply(['error'=>'Send application/json.'],415);
    $max = $limits[$route];
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0)>$max) reply(['error'=>'Request exceeds size limit.'],413);
    $body = file_get_contents('php://input',false,null,0,$max+1);
    if ($body === false || strlen($body)>$max) reply(['error'=>'Request exceeds size limit.'],413);
    $data = json_decode($body,true,128,JSON_THROW_ON_ERROR);
    if (!is_array($data)) throw new InvalidArgumentException('Expected a JSON object.');
    if ($route === 'analyze') {
        checkModelFields($data,['schemaVersion','glacier','before','after','question','history']);
        if (!allowChat()) reply(['error'=>'Too many questions. Try again in a minute.'],429);
    }
    $result = match($route) {
        'trace'=>traceFronts($data), 'projection'=>projectionRows($data),
        'segment'=>compareGrids($data), 'analyze'=>glacierAnalysis($data,$catalog,$key)
    };
    reply($result);
} catch (InvalidArgumentException | JsonException $error) {
    reply(['error'=>$error->getMessage()],400);
} catch (Throwable) {
    reply(['error'=>'CryoTrace could not complete the request.'],500);
}
