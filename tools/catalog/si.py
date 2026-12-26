"""Colección Numismática Nacional (Smithsonian, metadatos CC0) → tipos de moneda en español.
Uso: python3 -I si.py withtext.json salida.json"""
import json, re, sys, collections, statistics, difflib, unicodedata
D = json.load(open(sys.argv[1]))
CO = {'China':'China','United States':'Estados Unidos','Korea':'Corea','South Korea':'Corea del Sur','Japan':'Japón','Byzantine Empire':'Imperio bizantino','South Africa':'Sudáfrica','Mexico':'México','United Kingdom':'Reino Unido','Britain':'Reino Unido','England':'Inglaterra','Great Britain':'Reino Unido','Scotland':'Escocia','Colombia':'Colombia','France':'Francia','Peru':'Perú','Russia':'Rusia','Germany':'Alemania','Brazil':'Brasil','Chile':'Chile','British West Africa':'África Occidental Británica','Cameroon':'Camerún','Australia':'Australia','Guatemala':'Guatemala','Spain':'España','Costa Rica':'Costa Rica','Ghana':'Ghana','Italy':'Italia','Canada':'Canadá','Portuguese Guinea':'Guinea Portuguesa','Cyprus':'Chipre','Massachusetts':'Colonia de Massachusetts','Belgium':'Bélgica','São Tomé e Príncipe':'Santo Tomé y Príncipe','Austria':'Austria','Netherlands':'Países Bajos','South African Republic':'República Sudafricana (Transvaal)','India':'India','Cape Verde':'Cabo Verde','Philippines':'Filipinas','Philippines (United States)':'Filipinas (EE. UU.)','The Gambia':'Gambia','Sierra Leone':'Sierra Leona','Manchukuo':'Manchukuo','Sweden':'Suecia','West African Monetary Union':'Unión Monetaria de África Occidental','Denmark':'Dinamarca','Ecuador':'Ecuador','Ireland':'Irlanda','Malaysia':'Malasia','Liberia':'Liberia','Maryland':'Colonia de Maryland','Zambia':'Zambia','Tanzania':'Tanzania','Greece':'Grecia','French West Africa':'África Occidental Francesa','Barbados':'Barbados','Venezuela':'Venezuela','United States: Colorado':'Estados Unidos (Colorado)','Belize':'Belice','Bolivia':'Bolivia','Nigeria':'Nigeria','Malta':'Malta','Croatia':'Croacia','United States: Vermont':'República de Vermont','Mali':'Malí','Norway':'Noruega','Togo':'Togo','Kenya':'Kenia','British India':'India Británica','Cuba':'Cuba','Portugal':'Portugal','Hawaii':'Reino de Hawái','Bermuda':'Bermudas','French Colonies':'Colonias francesas','United States: American Colonies':'Colonias británicas de Norteamérica','American colonies':'Colonias británicas de Norteamérica','American Colonies':'Colonias británicas de Norteamérica','Bosnia':'Bosnia y Herzegovina','Nueva Granada (Colombia)':'Nueva Granada','Czechoslovakia':'Checoslovaquia','Switzerland':'Suiza','New Zealand':'Nueva Zelanda','El Salvador':'El Salvador','Honduras':'Honduras','Thailand':'Tailandia','Empire of Trebizond':'Imperio de Trebisonda','Poland':'Polonia','Fiji':'Fiyi','Guinea':'Guinea','Uganda':'Uganda','Czech Republic':'República Checa','Argentina':'Argentina','French Equatorial Africa':'África Ecuatorial Francesa','Hong Kong':'Hong Kong','Taiwan':'Taiwán','Formosa (Taiwan)':'Taiwán','Egypt':'Egipto','Israel':'Israel','Holy Roman Empire':'Sacro Imperio','New Jersey':'Nueva Jersey','United States: New Jersey':'Nueva Jersey','Virginia':'Colonia de Virginia','Uruguay':'Uruguay','Saudi Arabia':'Arabia Saudí','Sommer Islands':'Islas Somers (Bermudas)','East Caribbean States':'Estados del Caribe Oriental','Netherlands Antilles':'Antillas Neerlandesas','United Kingdom: England':'Inglaterra','Equatorial African States':'Estados del África Ecuatorial','Hungary':'Hungría','United Arab Emirates':'Emiratos Árabes Unidos','Iceland':'Islandia','Jamaica':'Jamaica','Madagascar':'Madagascar','Holland':'Holanda','United States: New York':'Nueva York','New York':'Nueva York','Danish West Indies':'Indias Occidentales Danesas','Rwanda':'Ruanda','Mongolia':'Mongolia','Finland':'Finlandia','Bahamas':'Bahamas','Panama':'Panamá','Ethiopia':'Etiopía','Turkey':'Turquía','Bulgaria':'Bulgaria','United States: Connecticut':'Connecticut','United States: Connecticut, New Haven':'Connecticut','Zimbabwe':'Zimbabue','French India':'India Francesa','Zanzibar':'Zanzíbar','Monaco':'Mónaco','Annam':'Annam (Vietnam)','Gold Coast':'Costa de Oro','Granadine Confederation (Colombia)':'Confederación Granadina','Gibraltar':'Gibraltar','Macau':'Macao','Empire of Nicaea':'Imperio de Nicea','Dutch East India Company':'Compañía Neerlandesa de las Indias','Korea (Japanese Protectorate)':'Corea','Aruba':'Aruba','Mauritius':'Mauricio','Bangladesh':'Bangladés','Oman':'Omán','Saxe-Meiningen':'Sajonia-Meiningen','Germany: Baden':'Baden','German New Guinea':'Nueva Guinea Alemana','British Virgin Islands':'Islas Vírgenes Británicas','Comoros':'Comoras','Haiti':'Haití','Djibouti':'Yibuti','Luxembourg':'Luxemburgo','Morocco':'Marruecos','Guernsey':'Guernsey','Iraq':'Irak','Ionian Islands':'Islas Jónicas','Dutch East Indies':'Indias Orientales Neerlandesas','Prussia':'Prusia','Mengchiang':'Mengjiang','Paraguay':'Paraguay','Rusisa':'Rusia','United State':'Estados Unidos','ChIna':'China','CHina':'China','Japn':'Japón','Birtain':'Reino Unido','Philipines':'Filipinas','Tanzanina':'Tanzania','China (Japan)':'China (ocupación japonesa)','Bahama Islands':'Bahamas','British Isles: Ireland':'Irlanda','Empire o f Trebizond':'Imperio de Trebisonda','Japan: Okinawa':'Japón'}
for k in list(CO):
    pass
US = {'cent':'centavo','cents':'centavos','dollar':'dólar','dollars':'dólares','dime':'dime','penny':'penique','pence':'peniques','shilling':'chelín','shillings':'chelines','sovereign':'soberano','sovereigns':'soberanos','pound':'libra','pounds':'libras','franc':'franco','francs':'francos','peso':'peso','pesos':'pesos','escudo':'escudo','escudos':'escudos','real':'real','reales':'reales','reis':'reis','centavo':'centavo','centavos':'centavos','centimes':'céntimos','centimos':'céntimos','lire':'liras','lira':'lira','crown':'corona','crowns':'coronas','rand':'rand','pond':'pond','yen':'yenes','sen':'sen','won':'won','hwan':'hwan','chon':'chon','fun':'fun','yang':'yang','fen':'fen','jiao':'jiao','yuan':'yuan','cash':'cash','mark':'marco','marks':'marcos','pfennig':'pfennig','ruble':'rublo','rubles':'rublos','kopeks':'kópeks','kopek':'kópek','gulden':'gulden','ducat':'ducado','ducats':'ducados','florin':'florín','florins':'florines','farthing':'cuarto de penique','krone':'corona','kroner':'coronas','krona':'corona','kronor':'coronas','ore':'öre','öre':'öre','rupee':'rupia','rupees':'rupias','anna':'anna','annas':'annas','colones':'colones','colon':'colón','bolivares':'bolívares','bolivar':'bolívar','kwacha':'kwacha','ngwee':'ngwee','pesewa':'pesewa','pesewas':'pesewas','mil':'mil','mils':'mils','baht':'baht','sentimos':'céntimos','piso':'peso','lipa':'lipas','kuna':'kunas','sucre':'sucre','sucres':'sucres','quetzal':'quetzal','quetzales':'quetzales','balboa':'balboa','lempira':'lempira','lempiras':'lempiras','thaler':'tálero','thalers':'táleros','guilder':'florín','guilders':'florines','stater':'estátera','drachma':'dracma','drachmes':'dracmas','drachmai':'dracmas','obol':'óbolo','zloty':'esloti','koruna':'corona','koruny':'coronas','haléřů':'háleřů','haler':'háler','forint':'forinto','fils':'fils','cedi':'cedi','cedis':'cedis','sou':'sou','sous':'sous','ecu':'escudo','sol':'sol','soles':'soles','dinero':'dinero','dineros':'dineros','dinar':'dinar','dinars':'dinares','noble':'noble','nobles':'nobles','angel':'ángel','guinea':'guinea','guineas':'guineas','solidus':'sólido','follis':'follis','tremissis':'tremís','semissis':'semís','miliaresion':'miliaresion','hyperpyron':'hiperpirón','hexagram':'hexagrama','aspron':'aspron','decanummium':'decanummium','pentanummium':'pentanummium','peseta':'peseta','pesetas':'pesetas','euro':'euro','euros':'euros','leone':'leone','leones':'leones','macuta':'macuta','macutas':'macutas','kobo':'kobo','naira':'naira','lats':'lats','groszy':'groszy','stotinki':'stotinki','lev':'lev','leva':'leva','condor':'cóndor','condors':'cóndores','ryal':'ryal','riyal':'riyal','piastre':'piastra','piastres':'piastras','para':'para','rin':'rin','mon':'mon','shu':'shu','bu':'bu','butut':'butut','bututs':'bututs','dalasi':'dalasi','dalasis':'dalasis','toea':'toea','kina':'kina','stiver':'stuiver','stivers':'stuivers','penni':'penni','markka':'markka','markkaa':'markkaa','eyrir':'eyrir','aurar':'aurar','rappen':'rappen','schilling':'chelín','schillings':'chelines','groschen':'groschen','pingin':'pingin','pingins':'pinginí','talbot':'talbot','drachm':'dracma','rigsdaler':'rigsdaler','skilling':'skilling','heller':'heller','kreuzer':'kreuzer','testoon':'testón','groat':'groat','unite':'unite','laurel':'laurel','moidore':'moeda'}
FRAC={'1/2':'½','1/4':'¼','3/4':'¾','1/8':'⅛','2 1/2':'2½','1/3':'⅓','2/3':'⅔'}
NOUN_FIX={'Fugio Cent':'Fugio cent','Trade Dollar':'Dólar de comercio','Morgan Dollar':'Dólar Morgan','Pine Tree Shilling':'Chelín del Pino','Oak Tree Shilling':'Chelín del Roble','New England Shilling':'Chelín de Nueva Inglaterra','Willow Tree Shilling':'Chelín del Sauce','Pine Tree 6 Pence':'6 peniques del Pino','Pine Tree 3 Pence':'3 peniques del Pino','Oak Tree 6 Pence':'6 peniques del Roble','Oak Tree 3 Pence':'3 peniques del Roble','Oak Tree 2 Pence':'2 peniques del Roble','New Jersey Copper':'Cobre de Nueva Jersey','Connecticut Copper':'Cobre de Connecticut','Vermont Copper':'Cobre de Vermont','New York Copper':'Cobre de Nueva York','Nova Constellatio':'Nova Constellatio','Nova Eborac Copper':'Nova Eborac','Washington Piece':'Moneda de Washington','Immunis Columbia':'Immunis Columbia','Continental Dollar':'Dólar continental','Lord Baltimore Shilling':'Chelín de lord Baltimore','Lord Baltimore 6 Pence':'6 peniques de lord Baltimore','Hibernia 1/2 Penny':'½ penique Hibernia','Hibernia 1/4 Penny':'¼ de penique Hibernia','Penny Rosa Americana':'Penique Rosa Americana','Pence Rosa Americana':'Rosa Americana','Anonymous Follis':'Follis anónimo','Billon Trachy':'Trachy de vellón','Billon Aspron Trachy':'Aspron trachy de vellón','Electrum Aspron Trachy':'Aspron trachy de electro','Solidus (Histamenon Nomisma)':'Histamenon nomisma','Solidus (Tetarteron Nomisma)':'Tetarteron nomisma','Tetarteron':'Tetarteron','Tetrateron':'Tetarteron','Lesher Dollar':'Dólar Lesher','Sou Marque':'Sou marqué','Bar Cent':'Bar cent','Asper':'Aspro','Poltina':'Poltina','Bronze':'Bronce'}
CH={'KANGHSI':'康熙','CHIENLUNG':'乾隆','SHUNCHIH':'順治','CHUNGCHENG':'崇禎','KAIYUAN':'開元','SHUNHSI':'淳熙','CHIATING':'嘉定','YUANFENG':'元豐','HUNGWU':'洪武','TIENCHI':'天啟','YUNGCHENG':'雍正','HSINING':'熙寧','SHAOSHENG':'紹聖','CHENGHO':'政和','HSUANHO':'宣和','YUANYU':'元祐','HUANGSUNG':'皇宋','CHINGYUAN':'慶元','YUNGLI':'永曆','SHUNYU':'淳祐','SHAOTING':'紹定','SHENGSUNG':'聖宋','CHIACHING_':'嘉慶','TACHUNG':'大中','HSIENSHUN':'咸淳','CHIHTAO':'至道','CHIENYUAN':'乾元','LIYUNG':'利用','TAOKUANG':'道光','TIENSHENG':'天聖','CHIATAI':'嘉泰','HSIENFU':'祥符','WANLI':'萬曆','CHIAYU':'嘉祐','TATING':'大定','SUNGYUAN':'宋元','HUNGHUA':'洪化','CHINGTING':'景定','CHIENYEN':'建炎','CHIHPING':'治平','SHAOHSI':'紹熙','CHOUYUAN':'周元','SHUNHUA':'淳化','CHIHCHENG':'至正','YUNGLO':'永樂','KUANGHSU':'光緒','HSIENFENG':'咸豐','HSIENPING':'咸平','TAKUAN':'大觀','KAIHSI':'開禧','CHINGYU':'景祐','CHIAHSI':'嘉熙','YUANFU':'元符','SHAOHSING':'紹興','YUMIN':'裕民','MINGTAO':'明道','TAIPING':'太平','TASUNG':'大宋','CHENGLUNG':'正隆','SHUNGNING':'崇寧','CHIACHING':'嘉靖','LUNGWU':'隆武','CHIHO':'至和','CHINGTE':'景德','HSINGCHAO':'興朝','HUNGKUANG':'弘光','TASHUN':'大順','CHENGTE':'正德','TIENHSI':'天禧','CHIHTA':'至大','CHAOWU':'昭武','CHIENTAO':'乾道','TAICHANG':'泰昌','HSUNTE':'宣德','HSUANTE':'宣德','HUNGCHIH':'弘治','TAIHO':'泰和','LUNGCHING':'隆慶','TANGKUO':'唐國','TUANPING':'端平','HSUANTUNG':'宣統','TAMING':'大明','TUNGCHIH':'同治','LUNGHSING':'隆興','TIENTING':'天定','KAICHING':'開慶','YUNGCHANG':'永昌','CHINGLI':'慶曆','TIENMING':'天命','SANGPYONG':'常平','KANEI':'寛永','CHOSON':'朝鮮','EIRAKU':'永樂','HAEDONG':'海東','TONGGUK':'東國','SAMHAN':'三韓','GENBUN':'元文'}
CHX={'WUZHU':'五銖','PANLIANG':'半兩','HUOCHUAN':'貨泉','TACHUANWUSHIH':'大泉五十','PUCHUAN':'布泉','WUHSINGTAPU':'五行大布','YUNGANWUZHU':'永安五銖','CHANGPINGWUZHU':'常平五銖','WUCHU':'五銖'}
SUF={'TUNGPAO':'通寶','YUANPAO':'元寶','CHUNGPAO':'重寶','TUNGBO':'通寶','TONGBO':'通寶','TSUHO':'通寳','TSUUHO':'通寳','CHUNGBO':'重寶'}
JP={'DAI':'大','NIHON':'日本','NIPPON':'日本','KOKU':'国','SHOWA':'昭和','TAISHO':'大正','TAISHŌ':'大正','MEIJI':'明治','HEISEI':'平成','NEN':'年','ICHI':'一','NI':'二','SAN':'三','SHI':'四','YON':'四','GO':'五','ROKU':'六','SHICHI':'七','NANA':'七','HACHI':'八','KU':'九','KYU':'九','KYŪ':'九','JU':'十','JŪ':'十','GAN':'元','SEN':'錢','YEN':'圓','EN':'円','RIN':'厘','HAN':'半','HYAKU':'百','GOJU':'五十','NIJU':'二十'}
def plain(s): return ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c))
def roman(txt):
    m = re.sub(r'\(?\s*Translation.*', '', txt, flags=re.S | re.I); m = re.sub(r'Romani[sz](ation|ed)\s*:?', '', m); return m.strip(' /()')
def hanzi(txt, clock, jp=False):
    r = roman(txt); toks = [t for t in re.split(r'[\s/]+', r) if t]; k = re.sub(r'[^A-Z]', '', plain(r).upper())
    if k in CHX: return CHX[k]
    for s, v in SUF.items():
        if k.endswith(s) or (s in k and len(k) - k.index(s) - len(s) < 3):
            h = k[:k.index(s)]
            if h == 'CHIACHING' and re.search(r"CH[’'`]ING", r): h = 'CHIACHING_'
            if h in CH: q = CH[h] + v; return q[0] + q[2] + q[1] + q[3] if clock else q
    if jp and toks:
        out = [JP.get(plain(t).upper()) or JP.get(t.upper()) for t in toks]
        if all(out): return ''.join(out)
    return None
# vocabulario de diseño: (expresión, frase en español, motivo, tipo) tipo m=principal, x=complemento
V=[(r'george v?i\b.*and.*elizabeth',None,None,'m'),
# personas cuyo nombre o atuendo contiene palabras de otro motivo (sun, crown, cross, flowers…)
(r'sun yat','busto de Sun Yat-sen','p-man','m'),(r'yi sun','busto del almirante Yi Sun-sin','p-beard','m'),(r'dolley madison','busto de Dolley Madison','p-woman','m'),(r'mankiller','retrato de Wilma Mankiller','p-woman','m'),(r'otero-warren','retrato de Nina Otero-Warren','p-woman','m'),(r'eloy alfaro','retrato de Eloy Alfaro','p-beard','m'),(r'bust of tyche','busto de Tique con velo','p-veil','m'),(r'bust of irene','busto de la emperatriz Irene','p-crown','m'),(r'bust of (theophil|phoc|anastasius|leontius)','busto del emperador','p-crown','m'),(r'portrait bust wearing (crown|consular robes)','busto del emperador','p-crown','m'),
(r'christ',"Cristo con nimbo cruciforme",'p-beard','m'),(r'virgin|theotokos','la Virgen orante','p-veil','m'),(r'archangel|angel\b','un ángel','angel-wings','m'),(r'st\.? george|saint george','san Jorge y el dragón','mounted-knight','m'),(r'(slaying|spear).*dragon|dragon.*slay','un jinete que alancea al dragón','mounted-knight','m'),
(r'sacagawea',"Sacagawea con su hijo Jean Baptiste",'p-woman','m'),(r'seated (figure of )?liberty|liberty,? (is )?seated|liberty sits','la Libertad sentada','person','m'),(r'(standing|walking|striding) (figure of )?liberty|liberty (standing|walking|striding|holding)|full.?length.*liberty|statue of liberty','la Libertad en pie','person','m'),(r'liberty','busto de la Libertad','p-woman','m'),
(r'britannia','Britania sentada con escudo y tridente','trident','m'),(r'hibernia','Hibernia sentada con arpa','harp','m'),(r'victoria','busto de la reina Victoria','p-woman','m'),(r'elizabeth','busto de la reina Isabel II','p-woman','m'),(r'george washington|washington','busto de George Washington','p-man','m'),(r'abraham lincoln|lincoln','busto de Abraham Lincoln','p-beard','m'),(r'jefferson','busto de Thomas Jefferson','p-man','m'),(r'theodore','busto de Theodore Roosevelt','p-man','m'),(r'franklin d?\.? ?d?.*roosevelt|roosevelt','busto de Franklin D. Roosevelt','p-man','m'),(r'benjamin franklin|franklin','busto de Benjamin Franklin','p-man','m'),(r'kennedy','busto de John F. Kennedy','p-man','m'),(r'eisenhower','busto de Dwight D. Eisenhower','p-man','m'),(r'susan b','busto de Susan B. Anthony','p-woman','m'),(r'booker','busto de Booker T. Washington','p-man','m'),(r'daniel boone','Daniel Boone','p-man','m'),
(r'constantine|heraclius|constans|tiberius|justin|maurice|phocas|leo\b|basil|romanus|nicephorus|michael|alexius|manuel|john i|isaac|andronicus|emperor|empress','busto del emperador','p-crown','m'),
(r'riebeeck','busto de Jan van Riebeeck','p-man','m'),(r'kruger','busto de Paul Kruger','p-beard','m'),(r'bolivar','busto de Simón Bolívar','p-man','m'),(r'columbus','Cristóbal Colón','p-man','m'),(r'maria theresa','busto de María Teresa','p-woman','m'),(r'charles iii','busto de Carlos III','p-man','m'),(r'charles iv\b','busto de Carlos IV','p-man','m'),(r'ferdinand vii','busto de Fernando VII','p-man','m'),(r'ferdinand vi\b','busto de Fernando VI','p-man','m'),(r'philip v','busto de Felipe V','p-man','m'),(r'napoleon','busto de Napoleón','p-man','m'),(r'louis','busto del rey Luis','p-man','m'),(r'george','busto del rey Jorge','p-man','m'),(r'edward','busto del rey Eduardo','p-man','m'),(r'william','busto del rey Guillermo','p-man','m'),(r'charles','busto del rey Carlos','p-man','m'),(r'philip','busto del rey Felipe','p-man','m'),(r'ferdinand','busto del rey Fernando','p-man','m'),(r'nkrumah','busto de Kwame Nkrumah','p-man','m'),(r'kaunda','busto de Kenneth Kaunda','p-man','m'),(r'nyerere','busto de Julius Nyerere','p-man','m'),(r'kenyatta|moi\b','busto presidencial','p-man','m'),(r'juliana|wilhelmina|beatrix','busto de la reina','p-woman','m'),(r'queen','busto de la reina','p-woman','m'),(r'king\b','busto del rey','p-man','m'),(r'mercury','cabeza con pétaso alado','p-woman','m'),(r'ceres|marianne|sower','figura femenina de la República','p-woman','m'),
(r'native american|indian(?! ocean)','cabeza de un nativo americano','p-man','m'),(r'double.?headed eagle|two.?headed eagle','águila bicéfala','eagle-emblem','m'),(r'condor','un cóndor','eagle-emblem','m'),(r'eagle.*(snake|serpent)|(snake|serpent).*eagle','águila devorando una serpiente','eagle-head','m'),(r'eagle','un águila','eagle-emblem','m'),
(r'buffalo|bison','un bisonte','bison','m'),(r'lion','un león','lion','m'),(r'elephant','un elefante','elephant','m'),(r'springbok|gazelle|antelope|kudu|wildebeest','un antílope','antelope','m'),(r'llama','una llama','llama','m'),(r'kangaroo','un canguro','kangaroo','m'),(r'emu\b','un emú','ostrich','m'),(r'platypus','un ornitorrinco','platypus','m'),(r'beaver','un castor','beaver','m'),(r'bear\b','un oso','bear-head','m'),(r'horse|horseback|rider','un jinete a caballo','cavalry','m'),(r'bull\b|ox\b|cow\b','un toro','bull','m'),(r'butterfl','una mariposa','butterfly','m'),(r'fish|salmon|marlin','un pez','double-fish','m'),(r'turtle|tortoise','una tortuga','sea-turtle','m'),(r'crane|stork|heron|ibis|flamingo','un ave zancuda','ibis','m'),(r'dove','una paloma','peace-dove','m'),(r'rooster|cock\b|hen\b','un gallo','rooster','m'),(r'owl','un búho','owl','m'),(r'swan','un cisne','swan','m'),(r'crow bird|crow\'','el cuervo mitológico Yatagarasu','raven','m'),(r'sparrow','gorriones','swallow','m'),(r'bird','un ave','swallow','m'),(r'dragon','un dragón','dragon-spiral','m'),(r'crocodile|alligator','un cocodrilo','crocodile','m'),(r'snake|serpent','una serpiente','snake','m'),(r'bee\b','una abeja','bee','m'),
(r'mayflower|sailing|ship|caravel|galleon|sail\b|frigate|boat|canoe','un barco','galleon','m'),(r'monticello','la casa de Monticello','greek-temple','m'),(r'lincoln memorial','el Lincoln Memorial','greek-temple','m'),(r'white house','la Casa Blanca','capitol','m'),(r'independence hall','el Independence Hall','clock-tower','m'),(r'capitol','un capitolio','capitol','m'),(r'temple|parthenon','un templo','greek-temple','m'),(r'phoenix hall|byodo','el Pabellón del Fénix','pagoda','m'),(r'castle|fortress|tower|gate\b','un castillo','castle','m'),(r'church|cathedral|mosque','un templo','church','m'),(r'bridge','un puente','arch-bridge','m'),(r'lighthouse','un faro','lighthouse','m'),(r'liberty bell|bell\b','la Campana de la Libertad','ringing-bell','m'),(r'mount rushmore','el monte Rushmore','mountains','m'),(r'fuji','el monte Fuji','mountains','m'),(r'building|hall|cabin|house','un edificio','capitol','m'),(r'mountain','un paisaje de montaña','mountains','m'),
(r'coat of arms|arms|crest|heraldic|shield','un escudo de armas','shield','m'),(r'seal of|great seal|seal\b','un sello oficial','shield','m'),(r'harp','un arpa','harp','m'),(r'torch','una antorcha','torch','m'),(r'fasces','un fasces','fasces','m'),(r'chrysanthemum','un crisantemo','flower-emblem','m'),(r'paulownia|kiri|pawlonia','flores de paulonia','flower-emblem','m'),(r'cherry blossom|sakura','flores de cerezo','flower-emblem','m'),(r'maple leaf|maple leaves|maple','hojas de arce','maple-leaf','m'),(r'protea','una protea','lotus-flower','m'),(r'rose\b','una rosa','rose','m'),(r'pine tree','un pino','pine-tree','m'),(r'palm','una palmera','palm-tree','m'),(r'oak tree|willow','un árbol','oak','m'),(r'tree','un árbol','oak','m'),(r'cotton','una planta de algodón','cotton-flower','m'),(r'cocoa|cacao','vainas de cacao','plant-seed','m'),(r'coffee','una planta de café','coffee-beans','m'),(r'rice','espigas de arroz','wheat','m'),(r'corn\b|maize|wheat|grain','espigas','wheat','m'),(r'banana','un racimo de plátanos','banana-bunch','m'),(r'lotus','una flor de loto','lotus-flower','m'),(r'shamrock|clover','un trébol','shamrock','m'),(r'thistle','un cardo','flower-twirl','m'),(r'flower|blossom|floral|plant\b','un motivo floral','flowers','m'),(r'sundial','un reloj de sol','sun','m'),(r'\bsun\b','un sol','sun','m'),(r'crown\b','una corona','crown','m'),(r'crossed swords|sword','espadas cruzadas','crossed-swords','m'),(r'anchor','un ancla','anchor','m'),(r'key\b','una llave','key','m'),(r'plow|plough|tractor','un arado','wheat','m'),(r'globe|globus','un globo','world','m'),(r'\bmap\b|outline of','un mapa','world','m'),(r'stupa|pagoda','una pagoda','pagoda','m'),(r'mirror','el espejo sagrado','sun','m'),(r'patriarchal cross|cross potent|cross\b','una cruz','gothic-cross','m'),(r'monogram|cypher|cipher','un monograma',None,'m'),(r'(five|six|eight|four|three|circle of).{0,12}star|large star|\bstar\b(?!s)','una estrella','star-formation','m'),(r'bust|portrait|head\b|profile|facing (man|male)','un busto','p-man','m'),(r'woman|female|goddess|girl','una figura femenina','p-woman','m'),(r'\bman\b|male|figure|soldier|warrior|king|person','una figura humana','person','m'),
(r'\bm\b|\bk\b|\bi\b.*denomination','la marca de valor',None,'m'),
(r'wreath|garland','una guirnalda','laurels','m')]
X=[(r'wreath|laurel(s)? (crown|wreath)|laureate','corona de laurel'),(r'coronet','diadema'),(r'headdress','tocado de plumas'),(r'olive branch|\bbranch\b','rama de olivo'),(r'arrows','flechas en las garras'),(r'scroll','filacteria'),(r'\brays\b|sunburst','rayos'),(r'\bstars\b','estrellas'),(r'globus cruciger|globe','globo crucífero'),(r'scepter|sceptre','cetro'),(r'labarum','lábaro'),(r'gospels','los Evangelios'),(r'cornucopia','cornucopia'),(r'shield over|shield with','escudo en el pecho'),(r'wreath of (corn|wheat)|wheat|corn','espigas'),(r'phrygian|liberty cap|\bcap\b','gorro frigio'),(r'crown','corona'),(r'beaded|border of dots','gráfila de puntos')]
V=[(re.compile(r'\b(?:'+rx+')'),es,mo) for rx,es,mo,_ in V if es]; X=[(re.compile(r'\b(?:'+rx+')'),es) for rx,es in X]
def spanish(txt):
    t=txt.lower(); main=None
    t=re.sub(r'official seal( script)?|seal script|square (box )?(center |centre )?hole|heavenly stems|pellet[s]?','',t)
    for rx,es,mo in V:
        if rx.search(t): main=(es,mo,rx); break
    ex=[]
    for rx,es in X:
        if rx.search(t) and (not main or es not in main[0]) and len(ex)<2 and not (main and main[1]=='laurels' and 'corona de' in es): ex.append(es)
    side=' a la izquierda' if re.search(r'left[- ]?(side )?facing|facing left',t) and main and (main[1] or '').startswith('p-') else ' a la derecha' if re.search(r'right[- ]?facing|facing right',t) and main and (main[1] or '').startswith('p-') else ''
    if not main: return ('; '.join(ex).capitalize() if ex else ''), None
    s=main[0]+side; s=s[0].upper()+s[1:]
    if ex: s+=', con '+' y '.join(ex)
    return s, main[1]
def clean_legend(t):
    if not t or re.search(r'romani|transl|transition|unknown|\bdot\b|crescent|not visible|none|star at|\bN/?A\b|\?|\[|manchu|illegible|unreadable|needs',t,re.I): return ''
    t=re.sub(r'\s*/\s*','/',t.strip()); t=re.sub(r'\s+',' ',t)
    segs=[s.strip() for s in t.split('/') if s.strip()]; out=[]; 
    # une palabras sueltas (GEORGIUS / II / REX)
    for s in segs:
        if out and len(out[-1])<13 and len(s)<9 and not re.fullmatch(r'\d{4}',s) and not re.fullmatch(r'\d{4}',out[-1]): out[-1]+=' '+s
        else: out.append(s)
    return '/'.join(out)[:150]
def denom(t):
    s=t.split(',')[0].strip()
    for k,v in NOUN_FIX.items():
        m=re.fullmatch(r'(?:([\d/ ]+)\s+)?'+re.escape(k),s,re.I)
        if m: return ((m.group(1)+' ') if m.group(1) and m.group(1)!='1' else '')+v
    m=re.fullmatch(r'([\d,]+(?: \d/\d)?|\d/\d)\s+(.+)',t.strip().replace(', ',' ,, ').split(' ,, ')[0]) or re.fullmatch(r'([\d,]+(?: \d/\d)?|\d/\d)\s+(.+)',s)
    n,u=(m.group(1),m.group(2)) if m else ('',s)
    w=u.lower().split(); 
    if not w or not all(x in US for x in w[:1]) or len(w)>2: return None
    if len(w)==2 and w[1] not in US: return None
    es=' '.join(US[x] for x in w); n=n.replace(',','.')
    q=FRAC.get(n,n)
    if n in('1/2','1/4','1/3','1/8','2/3'):
        return f'{q} {es}' if n=='1/2' or n=='1/8' or True else ''
    if n=='1': es=re.sub(r'(yenes)$','yen',es)
    return (q+' '+es) if n else es[0].upper()+es[1:]
MET=[(r'bi-?metal|ring','BIM'),(r'electrum|\bel\b','El'),(r'billon','Bi'),(r'gold(?!en)(?!.*nordic)|\bau\b','Au'),(r'nordic','NG'),(r'platinum','Pt'),(r'palladium|goloid|titanium|plastic|paper|goldene|tin\b(?!-)|white metal|pewter',None),(r'copper.?(plated|clad|covered) (zinc)','Cu'),(r'(bronze|copper|brass).{0,3}(plated|clad|covered).*steel','CuFe'),(r'copper-nickel clad','CuNi'),(r'nickel.{0,3}(plated|clad).*steel|stainless|steel|iron','Fe'),(r'copper\s*[-;,/ ]*\s*nickel(?!-zinc)|cup?ro-?nick|nickel, balance copper|nickel; copper|cuni|copper, nickel','CuNi'),(r'alumini?um-?.?bronze|aluminium, bronze','AlBr'),(r'nickel-brass|nickel, brass|brass|manganese|cupro-zinc|copper ?- ?zinc|copper; zinc','Bs'),(r'silver|\bar\b|\bag\b','Ag'),(r'alumini?um','Al'),(r'nickel','Ni'),(r'bronze|\bae\b','Br'),(r'copper','Cu'),(r'lead','Pb'),(r'zinc','Zn')]
def metal(r):
    s=' ; '.join(re.sub(r'\(.*','',p) for p in r['ph'] if 'overall' in p and ('metal' in p or 'material' in p)).lower()
    if not s: return None
    for rx,k in MET:
        if re.search(rx,s): return k
    return None
def size(r):
    for p in r['ph']:
        m=re.search(r'overall:\s*(.*)',p)
        if not m: continue
        q=m.group(1); dd=[]
        for a,u in re.findall(r'(\d*\.?\d+)\s*(mm|cm)',q): dd.append(float(a)*(10 if u=='cm' else 1))
        m2=re.search(r'(\d*\.?\d+)\s*x\s*(\d*\.?\d+)\s*(mm|cm)',q)
        if m2 and len(dd)<2: dd.append(float(m2.group(1))*(10 if m2.group(3)=='cm' else 1))
        dd=[x for x in dd if 6<=x<=70]
        if dd: return max(dd)
    return None
def weight(r):
    for p in r['ph']:
        m=re.search(r'(\d*\.?\d+)\s*g(?:rams?)?\b',p)
        if m and .3<float(m.group(1))<200: return float(m.group(1))
    return None
BAD=re.compile(r'\b(pattern|error|trial|ingot|token|medal|counterfeit|fake|replica|copy|die|hub|splasher|uniface|planchet|specimen|play|jeton|blank|souvenir|so-called|game|bar|electrotype|cast|mis-?strike|brockage|love|engraved|amulet|experimental|slug|sample|master|authenticity|restrike|imitation|modified|proof set|ant nose|knife|spade|fantasy|bracteate|chopmark|modern|off-?center|double strike|clipped|overstrike|unidentified|unknown|coin\b(?= (blank|token)))\b',re.I)
def nrm(s):
    s=s.lower(); s=re.sub(r'\(?translation.*','',s,flags=re.S); s=re.sub(r'romani[sz]\w+:?','',s); s=re.sub(r'\d+','',s); s=re.sub(r'\b[a-z]{1,2}\b','',s); return re.sub(r'[\W_]+','',s)
def years(r):
    ys=[]; bc=False
    for t in [r['t']]+(r['date'] or [])+[r['y'] or '']:
        if re.search(r'BCE?\b',t): bc=True
        a=re.findall(r'(?<![\d,./])(\d{3,4})(?![\d,./])',re.sub(r'^[\d,./ ]+[A-Za-z]+','',t.split('(')[0]))
        ys+=[int(x) for x in a if 100<=int(x)<=2026]
        if ys: break
    if not ys: return None
    return (-max(ys),-min(ys)) if bc else (min(ys),max(ys))
grp={}; stat=collections.Counter()
for r in D:
    if BAD.search(r['t']) or any(BAD.search(n[1]) for n in r['notes'] if n[1].startswith('One (')) or any(re.search(r'\bpattern|counterfeit|\bcopy\b|replica|restrike|authenticity|private|imitation',n[1],re.I) for n in r['notes']): stat['descartada']+=1; continue
    segs=[x.strip() for x in r['t'].split(',')]; c=None
    for x in reversed(segs[1:]):
        x=re.sub(r'\s+\d.*$','',x).strip()
        if x in CO: c=x; break
    if not c:
        for x in (r['pl'] or '').split(':')[:1]:
            if x.strip() in CO: c=x.strip()
    if not c: stat['sin emisor']+=1; continue
    y=years(r)
    if not y: stat['sin fecha']+=1; continue
    asia=CO[c] in('China','Corea','Annam (Vietnam)') or (CO[c]=='Japón' and y[0]<1870)
    dn=denom(r['t']); hz=None
    if asia or CO[c]=='Japón':
        clock=bool(re.search('clockwise',(r['oi'] or ''),re.I)); hz=hanzi(r['ot'] or segs[0],clock,CO[c]=='Japón')
        if asia and hz is None: hz=hanzi(segs[0],clock)
        if not dn and hz: dn=re.sub(r"\s+",' ',segs[0]).strip().title().replace("'P","'p").replace("'T","'t").replace("'H","'h").replace("'C","'c").replace("'Ing","'ing")
    if not dn: stat['valor no reconocido']+=1; continue
    k=metal(r); 
    if not k or k=='BIM': stat['metal']+=1; continue
    dn=re.sub(r'^1 1 ','',dn); dn=re.sub(r'^1 ','1 ',dn)
    if CO[c]=='Japón' and re.search(r'^(½|1|2|5) (sen|rin)',dn) and y[0]>1869 and k=='Ag' and not (dn=='5 sen' and y[0]<1890): k='Br' if dn!='5 sen' else ('CuNi' if y[0]<1939 else 'Al')
    if CO[c]=='China' and re.search(r'^1 dólar',dn): k='Ag'
    if re.search(r'daalder',(r['rt'] or ''),re.I): continue
    mm=re.match(r'^([\d.]+)½? (\S+)(.*)$',dn)
    if mm:
        PL={'centavo':'centavos','dólar':'dólares','penique':'peniques','chelín':'chelines','libra':'libras','franco':'francos','corona':'coronas','marco':'marcos','rupia':'rupias','peso':'pesos','escudo':'escudos','florín':'florines','rublo':'rublos','lira':'liras','ducado':'ducados','sólido':'sólidos','yen':'yenes','real':'reales','céntimo':'céntimos'}; one=dn.startswith('1 '); w=mm.group(2)
        if one: w={v:k for k,v in PL.items()}.get(w,w)
        else: w=PL.get(w,w)
        dn=dn.replace(mm.group(2),w,1)
    r.update(C=CO[c],Y=y,N=dn,K=k,S=size(r),W=weight(r),H=hz,A=spanish(r['oi']),B=spanish(r['ri']))
    dz=' '.join(n[1].split(',')[0] for n in r['name'] if 'designer' in n[0])[:14] if r['C']=='Estados Unidos' and y[0]<1965 else ''
    era='' if r['C']!='Estados Unidos' or y[0]>=1965 else str(sum(y[0]>=q for q in (1796,1808,1838,1866,1892,1907,1916,1932)))
    kk=k if not(r['C']=='Estados Unidos' and y[0]>=1965 and k in('Ag','CuNi','Cu','CuFe','Ni')) else '*'
    grp.setdefault((r['C'],dn,kk,dz+era),[]).append(r)
types=[]
for key,rs in grp.items():
    cl=[]
    for r in rs:
        if r['H'] and key[0]=='Japón': r['HK']=re.sub('[一二三四五六七八九十元]+年','年',r['H'])
        else: r['HK']=r['H']
        a=(r['HK'] or nrm(r['ot']) or nrm(r['oi'])); b=nrm(r['rt']) or nrm(r['ri']); 
        if key[0] in('China','Corea'): b=nrm(r['rt'])[:24]
        for q in cl:
            if r['H'] and q['H']:
                big=(r['S'] or 24)>27.5
                if r['HK']==q['H'] and (key[0]=='Corea' or (key[0]=='Japón' and ((r['Y'][0]<1870 and big==q['g']) or (r['Y'][0]>=1870 and q['i']==(r['A'][1],r['B'][1])))) or (key[0]=='China' and (big==q['g']) and (q['i']==(r['A'][1],r['B'][1]) or True) and (difflib.SequenceMatcher(None,b,q['b']).ratio()>.55 or sum(1 for z in cl if z['H']==q['H'])>=3))): break
                continue
            if (r['H'] is None)!=(q['H'] is None): continue
            if key[0]=='Imperio bizantino' and max(r['Y'][0],q['rs'][0]['Y'][0])-min(r['Y'][1],q['rs'][0]['Y'][1])>60: continue   # Anastasio I y II no son el mismo tipo
            if ('Dolley' in (r['A'][0] or ''))!=('Dolley' in (q['rs'][0]['A'][0] or '')): continue
            if q['i']==(r['A'][1],r['B'][1]) and difflib.SequenceMatcher(None,a,q['a']).ratio()>.62 and difflib.SequenceMatcher(None,b,q['b']).ratio()>.62: break
            if difflib.SequenceMatcher(None,a+b,q['a']+q['b']).ratio()>.86: break
        else: q={'a':a,'b':b,'i':(r['A'][1],r['B'][1]),'H':r['HK'],'g':(r['S'] or 24)>27.5,'rs':[]}; cl.append(q)
        q['rs'].append(r)
    for q in cl:
        ks=collections.Counter(x['K'] for x in q['rs']); k2='CuNi' if key[2]=='*' and ks.get('CuNi') else ks.most_common(1)[0][0]
        types.append(((key[0],key[1],k2),q['rs'],q['rs'][0]['H']))
ref={}  # diámetros por país+valor+metal
for key,rs,_ in types: ref.setdefault(key[:3],[]).extend(x['S'] for x in rs if x['S'])
def med(a): return statistics.median(a) if a else None
STD={('Estados Unidos','5 centavos','Ag'):15.5,('Estados Unidos','10 centavos','Ag'):17.9,('Estados Unidos','20 dólares','Au'):34,('Estados Unidos','10 dólares','Au'):27,('Estados Unidos','5 dólares','Au'):21.6,('Estados Unidos','2½ dólares','Au'):18,('Estados Unidos','2 1/2 dólares','Au'):18,('Estados Unidos','1 dólar','Ag'):38.1,('Estados Unidos','25 centavos','Ag'):24.3,('Estados Unidos','50 centavos','Ag'):30.6,('Estados Unidos','1 centavo','Br'):19,('Estados Unidos','5 centavos','CuNi'):21.2}
out=[]
for key,rs,h in types:
    dm=med([x['S'] for x in rs if x['S']]); key=key[:3]; r0=med(ref[key])
    if r0 and dm and abs(dm-r0)/r0>.3 and len(ref[key])>4: dm=r0
    dm=dm or STD.get(key) or r0
    if not dm: stat['sin medida']+=len(rs); continue
    best=max(rs,key=lambda r:len(clean_legend(r['ot']))+len(clean_legend(r['rt']))+3*bool(r['A'][1])+3*bool(r['B'][1])-50*bool(re.search('worn|difficult',(r['oi'] or '')+(r['ri'] or ''),re.I)))
    h=best['H'] or h
    if not (h or best['A'][1] or clean_legend(best['ot'])) or not (h or best['B'][1] or clean_legend(best['rt'])): stat['sin diseño']+=len(rs); continue
    ya=min(x['Y'][0] for x in rs); yb=max(x['Y'][1] for x in rs)
    out.append(dict(rec=best['id'],n=key[1],c=key[0],k=key[2],y=[ya,yb],dm=round(dm,1),w=med([x['W'] for x in rs if x['W']]),cnt=len(rs),h=h,la=clean_legend(best['ot']),lb=clean_legend(best['rt']),oa=best['ot'],ob=best['rt'],ia=best['oi'],ib=best['ri'],da=best['A'][0],ma=best['A'][1],db=best['B'][0],mb=best['B'][1],ti=best['t'],nm=best['name'],pr=all(re.search('proof',x['t'],re.I) for x in rs),recs=[x['id'] for x in rs][:400]))
json.dump(out,open(sys.argv[2],'w'),ensure_ascii=False)
print(stat,len(out)); cc=collections.Counter(o['c'] for o in out); print(cc.most_common(130))
print('sin motivo a/b',sum(1 for o in out if not o['ma'] and not o['h']),sum(1 for o in out if not o['mb']))
