import {isScorerCompetition,isInternationalCompetition} from './competitions.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const value=v=>typeof v==='string'?v:v?.default||'';
const norm=v=>value(v).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const iso3={USA:'us',CAN:'ca',DEU:'de',GER:'de',SWE:'se',FIN:'fi',CZE:'cz',SVK:'sk',RUS:'ru',CHE:'ch',SUI:'ch',AUT:'at',DNK:'dk',DEN:'dk',NOR:'no',LVA:'lv',LAT:'lv',LTU:'lt',EST:'ee',BLR:'by',UKR:'ua',FRA:'fr',GBR:'gb',GB:'gb',SLO:'si',SVN:'si',POL:'pl',HUN:'hu',KAZ:'kz',AUS:'au',NLD:'nl',NED:'nl',BEL:'be',ITA:'it',JPN:'jp',KOR:'kr',CHN:'cn',HRV:'hr',CRO:'hr',ROU:'ro',ROM:'ro',ISL:'is'};
const aliases={england:'gb-eng',scotland:'gb-sct',wales:'gb-wls',northernireland:'gb-nir',usa:'us',unitedstates:'us',unitedstatesofamerica:'us',southkorea:'kr',northkorea:'kp',czechrepublic:'cz',ivorycoast:'ci',cotedivoire:'ci',turkey:'tr',russia:'ru',uae:'ae',capeverde:'cv',congodr:'cd',drcongo:'cd',republicofireland:'ie',kosovo:'xk',chinesetaipei:'tw'};
const de=new Intl.DisplayNames(['de'],{type:'region',fallback:'none'}),en=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
const countries=new Map();
const iso2=new Set('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW XK'.split(' '));
for(const code of iso2){for(const names of [de,en]){const n=names.of(code);if(n&&n!==code)countries.set(norm(n),code.toLowerCase());}}
export function countryCode(country){
 const raw=value(country).trim(),key=norm(raw);
 if(!key)return null;
 if(aliases[key])return aliases[key];
 if(iso3[raw.toUpperCase()])return iso3[raw.toUpperCase()];
 if(/^[a-z]{2}$/i.test(raw)&&iso2.has(raw.toUpperCase()))return raw.toLowerCase();
 return countries.get(key)||null;
}
export const countryLabel=country=>{const code=countryCode(country);return code==='gb-eng'?'England':code==='gb-sct'?'Schottland':code==='gb-wls'?'Wales':code==='gb-nir'?'Nordirland':code?de.of(code.toUpperCase())||value(country):value(country)};
export function brandImage(src,kind='logo'){return typeof src==='string'&&/^https:\/\//i.test(src)?'<img class="brand-icon brand-'+kind+'" src="'+esc(src)+'" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.hidden=true">':''}
export function countryFlag(country,src){const code=countryCode(country);return brandImage(src||(code?'https://flagcdn.com/w40/'+code+'.png':null),'flag')}
export const NHL_LOGO='https://a.espncdn.com/i/teamlogos/leagues/500/nhl.png';
const leagueLogo=l=>l?.logo||(l?.id===10000||l?.name==='NHL'?NHL_LOGO:Number(l?.id)>0&&Number(l.id)<10000?'https://media.api-sports.io/football/leagues/'+Number(l.id)+'.png':null);
const teamLogo=t=>t?.logo||(/^[A-Z]{3}$/.test(t?.abbrev||'')?'https://assets.nhle.com/logos/nhl/svg/'+t.abbrev+'_light.svg':Number(t?.id)>0?'https://media.api-sports.io/football/teams/'+Number(t.id)+'.png':null);
const chip=(label,icon,cls='')=>label?'<span class="brand-chip '+cls+'">'+icon+'<span>'+esc(label)+'</span></span>':'';
export function birthCountryOf(player){
 const candidates=[player?.birth?.country,player?.birthCountry,player?.birthCountryCode];
 return candidates.find(country=>countryCode(country))||null;
}
export function birthCountryLine(player){
 const country=birthCountryOf(player);
 return country?'<span class="brand-nationality" title="Geburtsland">'+countryFlag(country)+esc(countryLabel(country))+'</span>':'<span>Geburtsland nicht verfügbar</span>';
}
export function scorerBranding(league,player){
 const l=league||{},country=birthCountryOf(player);
 return '<div class="brand-row scorer-brand-row">'+(country?chip(countryLabel(country),countryFlag(country),'birth-country-chip'):chip('Geburtsland nicht verfügbar','','birth-country-chip'))+chip(l.name,brandImage(leagueLogo(l)))+'</div>';
}
export function scorerTeam(game,p){
 const teams=[game?.teams?.home,game?.teams?.away].filter(Boolean);
 return teams.find(t=>p.teamId!=null&&String(t.id)===String(p.teamId))||teams.find(t=>norm(t.abbrev)===norm(p.team)&&norm(p.team)||norm(t.name)===norm(p.team)&&norm(p.team))||null;
}
export function teamIcon(t){return brandImage(teamLogo(t))}
export function matchBranding(game){const h=game?.teams?.home,a=game?.teams?.away;return '<span class="brand-match-side">'+teamIcon(h)+esc(h?.name)+'</span><span aria-hidden="true"> – </span><span class="brand-match-side">'+teamIcon(a)+esc(a?.name)+'</span>'}
export function clubBranding(team,league,caption=''){return '<div class="brand-row profile-brand-row">'+(caption?'<span class="brand-caption">'+esc(caption)+'</span>':'')+chip(team?.name,teamIcon(team))+chip(league?.name,brandImage(leagueLogo(league)))+'</div>'}
export function profileSection(team,league){return '<div class="section-label branded-section"><span>'+teamIcon(team)+esc(team?.name||'Team nicht verfügbar')+'</span><span class="brand-separator">·</span><span>'+brandImage(leagueLogo(league))+esc(league?.name||'Wettbewerb nicht verfügbar')+'</span></div>'}
function domestic(s){const l=s?.league||{};return l.type==='League'||(isScorerCompetition(l)&&!isInternationalCompetition(l)&&!/pokal|cup|copa|coupe|supercup/i.test(l.name||''))}
function clubStat(s,nationality){return s?.team?.name&&norm(s.team.name)!==norm(nationality)&&countryCode(s.team.name)==null&&!s.team.national}
export function footballClub(stats=[],transfers=[],nationality){
 const valid=stats.filter(s=>clubStat(s,nationality));
 const transfer=transfers.find(t=>t?.to?.id&&t.date&&Date.parse(t.date)<=Date.now());
 const matches=transfer?valid.filter(s=>String(s.team.id)===String(transfer.to.id)):valid;
 const ordered=matches.slice().sort((a,b)=>Number(domestic(b))-Number(domestic(a))||Number(b.games?.appearences||0)-Number(a.games?.appearences||0));
 const best=ordered[0];
 if(transfer)return {team:best?.team||transfer.to,league:best&&domestic(best)?best.league:null,caption:'Aktueller Verein laut Transferdaten'};
 return best?{team:best.team,league:domestic(best)?best.league:null,caption:'Verein laut Saisonstatistik'}:null;
}
