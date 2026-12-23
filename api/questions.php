<?php
declare(strict_types=1);

const CRYO_QUESTION_TOPICS = [
    'melt'=>'What melt or mass-balance rates have researchers measured?',
    'future'=>'What do published studies project for this glacier by 2100?',
    'thickness'=>'How thick is the ice here?',
    'retreat'=>'How has the glacier front changed over time?',
    'flow'=>'How fast does this glacier flow?',
    'area'=>'How large is this glacier?',
    'satellite'=>'What do recent satellite images show?',
    'hazards'=>'What hazards have researchers identified near this glacier?',
];
const CRYO_QUESTION_PATTERNS = [
    'future'=>'/\b(?:future|forecast|predict\w*|project\w*|scenario\w*|could disappear|(?:20[3-9]\d|21\d\d))\b|\bwill\b.{0,90}\b(?:melt|retreat|disappear|grow|shrink|change|lose|happen|advance|survive)\w*/i',
    'melt'=>'/melt|ablat|mass balance|mass loss|losing ice|water equivalent/i',
    'thickness'=>'/thick|bedrock|ice depth/i',
    'hazards'=>'/hazard|flood|avalanche|landslide|risk/i',
    'flow'=>'/velocity|speed|how fast|flow|surge/i',
    'retreat'=>'/retreat|advanc|calv|front|terminus/i',
    'area'=>'/area|size|how large|how big|extent/i',
    'satellite'=>'/satellite|radar|imagery|image|snow cover/i',
];

function cryoQuestionTopic(string $question): ?string {
    foreach (CRYO_QUESTION_PATTERNS as $topic=>$pattern) {
        if (preg_match($pattern,$question)) return $topic;
    }
    return null;
}

function cryoPopularQuestions(string $site, ?string $topic=null): array {
    $filePath=dirname(realpath($_SERVER['DOCUMENT_ROOT'] ?? '') ?: dirname(__DIR__)).'/cryotrace-question-topics.json';
    $counts=[];
    if ($topic!==null || is_file($filePath)) {
        $file=@fopen($filePath,$topic===null?'rb':'c+');
        if (is_resource($file)) {
            try {
                if (flock($file,$topic===null?LOCK_SH:LOCK_EX)) {
                    $data=json_decode(stream_get_contents($file) ?: '',true);
                    if (!is_array($data)) $data=[];
                    if ($topic!==null && isset(CRYO_QUESTION_TOPICS[$topic])) {
                        $data[$site][$topic]=min(1_000_000,(int)($data[$site][$topic] ?? 0)+1);
                        rewind($file);
                        fwrite($file,json_encode($data,JSON_THROW_ON_ERROR));
                        ftruncate($file,ftell($file));
                        fflush($file);
                    }
                    $counts=array_intersect_key($data[$site] ?? [],CRYO_QUESTION_TOPICS);
                }
            } finally { fclose($file); }
        }
    }
    arsort($counts,SORT_NUMERIC);
    $questions=[];
    foreach (array_slice($counts,0,4,true) as $name=>$count) {
        if ($count>0) $questions[]=['question'=>CRYO_QUESTION_TOPICS[$name],'count'=>$count];
    }
    return [
        'questions'=>$questions,
        'starters'=>array_values(array_diff_key(array_slice(CRYO_QUESTION_TOPICS,0,4,true),$counts)),
    ];
}

function cryoFollowups(string $question, string $answer): array {
    $marker=strrpos($answer,"\nFOLLOW_UP_QUESTIONS:");
    $suggested=[];
    if ($marker!==false) {
        $payload=trim(substr($answer,$marker+strlen("\nFOLLOW_UP_QUESTIONS:")));
        $answer=rtrim(substr($answer,0,$marker));
        $parsed=json_decode($payload,true);
        if (is_array($parsed)) {
            foreach (array_slice($parsed,0,3) as $item) {
                $item=cryoText($item,145);
                if (str_ends_with($item,'?') && strlen($item)>=10 && strcasecmp($item,$question)!==0) {
                    $suggested[]=$item;
                }
            }
        }
    }
    $fallback=match(cryoQuestionTopic($question)) {
        'future'=>['Which emissions scenarios give different results?','What is the model’s baseline year?','What observations can help evaluate these projections?'],
        'melt'=>['How was that rate measured?','How does seasonal melt vary across this glacier?','What recent observations could update the estimate?'],
        'thickness'=>['Where on the glacier was the ice measured?','How has the thickness changed over time?','How do researchers measure ice thickness?'],
        'flow'=>['Where does the ice flow fastest?','How has the speed changed over time?','How is ice speed different from front retreat?'],
        default=>['What can satellite observations measure here?','Which study provides the strongest evidence?','What change is projected for this glacier?'],
    };
    return [$answer,array_slice(array_values(array_unique([...$suggested,...$fallback])),0,3)];
}
