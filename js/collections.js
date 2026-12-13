// Coleções/franquias de filmes reconhecidas pelo título.
// Os padrões rodam sobre o título normalizado (sem acentos, minúsculo).
// A ordem importa: o primeiro padrão que casar define a coleção.

import { normalize } from './m3u.js';

export const COLLECTIONS = [
  // Marvel
  { name: 'Vingadores', pattern: /vingadores|avengers/ },
  { name: 'Homem-Aranha', pattern: /homem[- ]?aranha|spider[- ]?man/ },
  { name: 'Homem de Ferro', pattern: /homem de ferro|iron man/ },
  { name: 'Capitão América', pattern: /capitao america|captain america/ },
  { name: 'Thor', pattern: /\bthor\b/ },
  { name: 'Hulk', pattern: /\bhulk\b/ },
  { name: 'Doutor Estranho', pattern: /doutor estranho|doctor strange/ },
  { name: 'Pantera Negra', pattern: /pantera negra|black panther/ },
  { name: 'Guardiões da Galáxia', pattern: /guardioes da galaxia|guardians of the galaxy/ },
  { name: 'Homem-Formiga', pattern: /homem[- ]?formiga|ant[- ]?man/ },
  { name: 'Capitã Marvel', pattern: /capita marvel|captain marvel/ },
  { name: 'Viúva Negra', pattern: /viuva negra|black widow/ },
  { name: 'Shang-Chi', pattern: /shang[- ]?chi/ },
  { name: 'Eternos', pattern: /eternos|eternals/ },
  { name: 'Deadpool', pattern: /deadpool/ },
  { name: 'Wolverine', pattern: /wolverine/ },
  { name: 'X-Men', pattern: /x[- ]?men/ },

  // DC
  { name: 'Batman', pattern: /batman/ },
  { name: 'Superman', pattern: /superman|super homem/ },
  { name: 'Mulher-Maravilha', pattern: /mulher[- ]?maravilha|wonder woman/ },
  { name: 'Liga da Justiça', pattern: /liga da justica|justice league/ },
  { name: 'Aquaman', pattern: /aquaman/ },
  { name: 'The Flash', pattern: /the flash\b|^flash\b/ },
  { name: 'Lanterna Verde', pattern: /lanterna verde|green lantern/ },
  { name: 'Esquadrão Suicida', pattern: /esquadrao suicida|suicide squad/ },
  { name: 'Shazam', pattern: /shazam/ },
  { name: 'Besouro Azul', pattern: /besouro azul|blue beetle/ },

  // Grandes franquias
  { name: 'Harry Potter', pattern: /harry potter/ },
  { name: 'Animais Fantásticos', pattern: /animais fantasticos|fantastic beasts/ },
  { name: 'O Senhor dos Anéis', pattern: /senhor dos aneis|lord of the rings/ },
  { name: 'O Hobbit', pattern: /hobbit/ },
  { name: 'Star Wars', pattern: /star wars|guerra nas estrelas/ },
  { name: 'Star Trek', pattern: /star trek|jornada nas estrelas/ },
  { name: 'Matrix', pattern: /matrix/ },
  { name: 'Velozes e Furiosos', pattern: /velozes e furiosos|fast (and|&) furious/ },
  { name: 'Piratas do Caribe', pattern: /piratas do caribe|pirates of the caribbean/ },
  { name: 'Missão Impossível', pattern: /missao impossivel|mission:? impossible/ },
  { name: 'James Bond', pattern: /james bond|\b007\b/ },
  { name: 'Jason Bourne', pattern: /bourne/ },
  { name: 'Exterminador do Futuro', pattern: /exterminador do futuro|terminator/ },
  { name: 'Alien', pattern: /\balien\b/ },
  { name: 'Predador', pattern: /predador|predator/ },
  { name: 'RoboCop', pattern: /robocop/ },
  { name: 'Rambo', pattern: /rambo/ },
  { name: 'Assassin\'s Creed', pattern: /assassin.?s creed/ },
  { name: 'Rocky', pattern: /rocky|\bcreed\b/ },
  { name: 'Duro de Matar', pattern: /duro de matar|die hard/ },
  { name: 'Máquina Mortífera', pattern: /maquina mortifera|lethal weapon/ },
  { name: 'Indiana Jones', pattern: /indiana jones/ },
  { name: 'De Volta para o Futuro', pattern: /de volta para o futuro|back to the future/ },
  { name: 'Jurassic Park', pattern: /jurassic|parque dos dinossauros/ },
  { name: 'O Poderoso Chefão', pattern: /poderoso chefao|godfather/ },
  { name: 'Kill Bill', pattern: /kill bill/ },
  { name: 'Planeta dos Macacos', pattern: /planeta dos macacos|planet of the apes/ },
  { name: 'Mad Max', pattern: /mad max/ },
  { name: 'Blade Runner', pattern: /blade runner/ },
  { name: 'Duna', pattern: /\bduna\b|\bdune\b/ },
  { name: 'Avatar', pattern: /avatar/ },
  { name: 'Transformers', pattern: /transformers/ },
  { name: 'Godzilla', pattern: /godzilla/ },
  { name: 'King Kong', pattern: /king kong/ },
  { name: 'Homens de Preto', pattern: /homens de preto|men in black/ },
  { name: 'Caça-Fantasmas', pattern: /caca.?.?fantasmas|ghostbusters/ },
  { name: 'Gremlins', pattern: /gremlins/ },
  { name: 'Jogos Vorazes', pattern: /jogos vorazes|hunger games/ },
  { name: 'Crepúsculo', pattern: /crepusculo|twilight/ },
  { name: 'Divergente', pattern: /divergente|divergent/ },
  { name: 'Percy Jackson', pattern: /percy jackson/ },
  { name: 'As Crônicas de Nárnia', pattern: /narnia/ },
  { name: 'Maze Runner', pattern: /maze runner|corredor do labirinto/ },
  { name: 'Jogos Mortais', pattern: /jogos mortais|\bsaw\b/ },
  { name: 'Invocação do Mal', pattern: /invocacao do mal|conjuring/ },
  { name: 'Annabelle', pattern: /annabelle/ },
  { name: 'Pânico', pattern: /panico|\bscream\b/ },
  { name: 'Sexta-Feira 13', pattern: /sexta.feira 13|friday the 13th/ },
  { name: 'Halloween', pattern: /halloween/ },
  { name: 'A Hora do Pesadelo', pattern: /hora do pesadelo|nightmare on elm/ },
  { name: 'Chucky', pattern: /chucky|brinquedo assassino/ },
  { name: 'Hellraiser', pattern: /hellraiser/ },
  { name: 'Poltergeist', pattern: /poltergeist/ },
  { name: 'O Exorcista', pattern: /exorcista|exorcist/ },
  { name: 'John Wick', pattern: /john wick/ },
  { name: 'Busca Implacável', pattern: /\btaken\b/ },
  { name: 'O Transportador', pattern: /transportador|transporter/ },
  { name: 'Resident Evil', pattern: /resident evil/ },
  { name: 'Mortal Kombat', pattern: /mortal kombat/ },
  { name: 'Silent Hill', pattern: /silent hill/ },
  { name: 'Tomb Raider', pattern: /tomb raider/ },
  { name: 'Warcraft', pattern: /warcraft/ },
  { name: 'Sin City', pattern: /sin city/ },
  { name: 'Sherlock Holmes', pattern: /sherlock holmes/ },
  { name: 'Um Lugar Silencioso', pattern: /um lugar silencioso|quiet place/ },
  { name: 'Top Gun', pattern: /top gun/ },
  { name: 'Kingsman', pattern: /kingsman/ },
  { name: 'Os Mercenários', pattern: /mercenarios|expendables/ },
  { name: 'Um Tira da Pesada', pattern: /um tira da pesada|beverly hills cop/ },
  { name: 'Karate Kid', pattern: /karate kid/ },
  { name: 'Jumanji', pattern: /jumanji/ },
  { name: 'Paddington', pattern: /paddington/ },
  { name: 'Sonic', pattern: /sonic/ },
  { name: 'Pokémon', pattern: /pokemon/ },
  { name: 'Super Mario', pattern: /super mario/ },

  // Animação
  { name: 'Shrek', pattern: /shrek/ },
  { name: 'Toy Story', pattern: /toy story/ },
  { name: 'Carros', pattern: /^carros\b|^cars\b/ },
  { name: 'Como Treinar o Seu Dragão', pattern: /como treinar o seu dragao|how to train your dragon/ },
  { name: 'Kung Fu Panda', pattern: /kung fu panda/ },
  { name: 'Madagascar', pattern: /madagascar/ },
  { name: 'A Era do Gelo', pattern: /era do gelo|ice age/ },
  { name: 'Procurando Nemo', pattern: /procurando nemo|finding nemo/ },
  { name: 'Monstros S.A.', pattern: /monstros sa|monsters,? inc/ },
  { name: 'Divertida Mente', pattern: /divertida mente|inside out/ },
  { name: 'Frozen', pattern: /frozen|uma aventura congelante/ },
  { name: 'Moana', pattern: /moana/ },
  { name: 'O Rei Leão', pattern: /rei leao|lion king/ },
  { name: 'Aladdin', pattern: /aladdin/ },
  { name: 'A Bela e a Fera', pattern: /bela e a fera|beauty and the beast/ },
  { name: 'Cinderela', pattern: /cinderela|cinderella/ },
  { name: 'Branca de Neve', pattern: /branca de neve|snow white/ },
  { name: 'Pinóquio', pattern: /pinoquio|pinocchio/ },
  { name: 'Peter Pan', pattern: /peter pan/ },
  { name: 'Alice no País das Maravilhas', pattern: /alice no pais das maravilhas|alice in wonderland/ },
  { name: 'LEGO', pattern: /\blego\b/ },

  // Nacionais
  { name: 'Tropa de Elite', pattern: /tropa de elite/ },
  { name: 'Minha Mãe é uma Peça', pattern: /minha mae e uma peca/ },
  { name: 'Se Eu Fosse Você', pattern: /se eu fosse voce/ },
  { name: 'O Auto da Compadecida', pattern: /auto da compadecida/ },
  { name: 'Até que a Sorte nos Separe', pattern: /ate que a sorte nos separe/ },
];

/** Nome da coleção a que o título pertence, ou null. */
export function collectionFor(title) {
  const text = normalize(title);
  for (const collection of COLLECTIONS) {
    if (collection.pattern.test(text)) return collection.name;
  }
  return null;
}

/** Ano do título, se houver (ex.: "Filme (2019)"). */
export function yearOf(title) {
  const match = String(title || '').match(/\((19|20)\d{2}\)/);
  return match ? Number(match[0].slice(1, 5)) : 9999;
}
