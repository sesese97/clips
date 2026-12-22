import list from './names.json' with { type: 'json' }
export const roster = list
export const teams = `Arizona Cardinals|cardenales|Arizona|ARI
Atlanta Falcons|halcones de atlanta|Atlanta|atl
Baltimore Ravens|cuervos|Baltimore|BAL
Buffalo Bills|búfalo|Buffalo|BUF
Carolina Panthers|panteras|Carolina|CAR
Chicago Bears|osos|Chicago|CHI
Cincinnati Bengals|bengalíes|cincinati|Cincinnati|CIN
Cleveland Browns|cafés de cleveland|Cleveland|CLE
Dallas Cowboys|Vaqueros|vaqueros de dallas|dallas|cow boys|DAL
Denver Broncos|Denver|DEN
Detroit Lions|leones|Detroit|DET
Green Bay Packers|empacadores|green bay|GB
Houston Texans|texanos|Houston|HOU
Indianapolis Colts|potros|Indianápolis|IND
Jacksonville Jaguars|jaguares|Jacksonville|JAX
Kansas City Chiefs|jefes|kansas city|chiefs de kansas|KC
Las Vegas Raiders|malosos|raiders de las vegas|las vegas|LV
Los Angeles Chargers|cargadores|LA chargers|LAC
Los Angeles Rams|carneros|LA Rams|LAR
Miami Dolphins|delfines|Miami|MIA
Minnesota Vikings|vikingos|Minnesota|MIN
New England Patriots|patriotas|nueva inglaterra|pats|New England|NE
New Orleans Saints|santos|nueva orleans|new orleans|NO
New York Giants|gigantes|gigantes de nueva york|NYG
New York Jets|jets de nueva york|NYJ
Philadelphia Eagles|águilas|filadelfia|Philadelphia|PHI
Pittsburgh Steelers|acereros|pitsburg|pittsburgh|PIT
San Francisco 49ers|niners|gambusinos|forty niners|san francisco|SF
Seattle Seahawks|halcones marinos|seattle|SEA
Tampa Bay Buccaneers|bucaneros|bucs|tampa bay|TB
Tennessee Titans|titanes|Tennessee|TEN
Washington Commanders|comandantes|washington|WAS`
  .split('\n')
  .map((x) => x.split('|'))
export const variants = {
  'Patrick Mahomes':
    'patrick homes|patrick holmes|patric ma jomes|patri moles|patric maones|patrick maones|mahomes',
  'Josh Allen': 'yosh alen|josh alen|josh alan|yosh allen',
  'Bijan Robinson': 'vijan robinson|biyan robinson|bichan robinson|bijan|vijan',
  'Drake Maye': 'drake maid|drake may|dreik mei|drake mei',
  'CeeDee Lamb': 'cd lamb|cidí lamb|si di lamb|sidi lam|sidi lamb|cd lam|c d lamb',
  'Jaxon Smith-Njigba':
    'jsn|j s n|jota ese ene|jackson smith enigma|jaxon smith njigba|jackson smith njigba',
  "Ja'Marr Chase": 'yamar cheis|jamar chase|yamar chase|jamarr chase',
  'Amon-Ra St. Brown': 'amonra|amon ra|amon ra saint brown|amonra saint brown',
  'Christian McCaffrey': 'cmc|christian mc cafrey|c m c|cristian macafri|mccaffrey',
  "De'Von Achane": 'devon achan|de von achane|devon eichen|devon a chain|a chain|achane',
  'Dak Prescott': 'dac prescott|duck prescott|dac prescot|doc prescott|prescott',
  'Tucker Kraft': 'tocker craf|tocker craft|tucker craft|tuckercraf',
  'Javonte Williams': 'yabonte williams|jabonte williams|yavonte williams',
  'Jahmyr Gibbs': 'yamir gibbs|jamir gibbs|jamyr gibbs|gibbs',
  'Malachi Fields': 'malakai fields|malaqui fields|malachi fills|malakai fils|malaki fields',
  'Xavier Hutchinson': 'xavier hutchison|savier hutchinson|javier hutchinson|xavier hachinson',
  'Travis Kelce': 'travis kelsey|travis kelci|travis kelsi|kelce',
  'Joe Burrow': 'yó burro|joe burro|joe barrow|burrow',
  'Saquon Barkley': 'saquon barcley|sakuon barkley|saquon|saquón barcli',
  'Justin Jefferson': 'yustin jefferson|justin jeferson|jjettas',
  'Bucky Irving': 'baqui irving|baki irving|bucky irvin',
  'Jalen Hurts': 'yalen hurts|jalen hertz|jeylen hurst',
  'Trey McBride': 'trey mcbright|trei macbraid|trey mcbride|mcbright',
  waivers: 'weivers|weibers|weyvers|waiber|weibers',
  quarterback: 'coreback|corback|cuarterback|quarter back',
  'tight end': 'tiden|taid end|tai end|tait end',
  'wide receiver': 'guay receiver|wide reciver|waid receiver',
  touchdown: 'touch down|tachdaun|tachdown',
  rookie: 'ruki|ruqui|rucqui',
  NFL: 'ene efe ele|n f l',
  fantasy: 'fantasi football|fantasí',
  refractor: 'refracter',
  autografiada: 'autografiana',
  'pack opening': 'pac opening|pack openin',
  Topps: 'tops chrome',
  Panini: 'paninni',
}
