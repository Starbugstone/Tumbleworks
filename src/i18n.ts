import { BANK_TITLES } from './i18n-bank';
import { numbered } from './numbered';
import { locale } from './preferences';
import type { Color } from './sim/types';
import type { Difficulty } from './engine/contracts';

/** Both languages live at each call site, so new player-facing copy cannot silently omit French. */
export const t = (english: string, french: string): string => locale() === 'fr' ? french : english;
export const colorName = (color: Color): string => ({ red: t('red', 'rouge'), blue: t('blue', 'bleu'), green: t('green', 'vert'), yellow: t('yellow', 'jaune'), orange: t('orange', 'orange'), black: t('black', 'noir'), white: t('white', 'blanc') } satisfies Record<Color, string>)[color];
export const patternName = (color: Color): string => ({ red: t('Ring', 'Anneau'), blue: t('Diamond', 'Losange'), green: t('Triangle', 'Triangle'), yellow: t('Star', 'Étoile'), orange: t('Cross', 'Croix'), black: t('Dots', 'Points'), white: t('Heart', 'Cœur') } satisfies Record<Color, string>)[color];
export const difficultyName = (difficulty: Difficulty): string => ({ 'Getting started': t('Getting started', 'Premiers pas'), 'Finding a rhythm': t('Finding a rhythm', 'Trouver le rythme'), 'Thinking ahead': t('Thinking ahead', 'Anticiper'), 'Full spectrum': t('Full spectrum', 'Toutes les couleurs') })[difficulty];
/** Every campaign level: a run opens with its first level ID and the titles that follow take the next numbers. Titles of bank levels live in `i18n-bank.ts`, which production leaves out. */
const frenchTitles: Readonly<Record<string, string>> = { ...Object.fromEntries([
  ['board-1', 'Faire de la place', 'Une couleur d’avance'],
  ['board-17', 'Goulot étroit'],
  ['board-31', 'Deux par deux', 'Une troisième colonne'],
  ['board-40', 'Moins de quais que de couleurs', 'Du jaune, sans quai libre', 'Un quai chacun', 'L’orange arrive', 'Colonnes profondes'],
  ['board-46', 'Le premier huit', 'Neuf plateaux', 'Quais encombrés', 'Dix plateaux', 'Piles inégales', 'Le temps de penser', 'Caisses de six', 'Huit et quatre',
    'Cinq dans l’étau', 'Étagères pleines', 'Caisses de trois', 'Douze sur trois', 'Neuf sur trois', 'Une colonne profonde', 'Encore des petites caisses',
    'Le noir arrive', 'Quatre fois trois', 'Deux sur quatre', 'Neuf et cinq', 'Hauteurs inégales', 'Dix et quatre', 'Deux hautes piles', 'Noir et trois',
    'La grande étagère', 'Du noir dans le lot', 'Six couleurs', 'Profond et étroit', 'Courts et pleins', 'Du noir sur le pont', 'Deux quais, dix plateaux',
    'Tirer ensemble', 'Deux quais à partager', 'Trois branches', 'Places de passage', 'Hautes piles, virages serrés', 'Quatre voies à ouvrir', 'Chaque caisse compte',
    'Douze caisses à placer', 'Le passage étroit', 'Garder un peu de place', 'Trois tailles à tour de rôle', 'Petites caisses, longues files', 'Réserves profondes',
    'Le grand croisement', 'Du noir entre les piles', 'Un croisement tranquille', 'Deux quais bien occupés', 'Les longues piles', 'Un peu plus de place',
    'Des caisses en réserve', 'Petites caisses, sangles croisées', 'De part et d’autre du tapis', 'De la place pour la prochaine caisse',
    'Les petits chargements d’abord', 'Deux files à surveiller', 'Une caisse pour plus tard', 'Au-delà du virage', 'Garder un quai libre', 'Une caisse à la fois',
    'Avant le volet', 'Trouver l’ouverture', 'Le quai derrière le volet', 'Le temps de souffler', 'Une poignée, un volet', 'Ouvrir le quai suivant',
    'Le dernier tour serré', 'Retour aux quais',
    'À l’abri de la crête', 'La fourche enneigée', 'Encordés', 'Sous la corniche', 'La congère fendue', 'Une poudrée de neige',
    'Le pont de neige', 'Au croisement des traces', 'Le couloir d’avalanche', 'Le grand air du sommet', 'La première étoile',
    'Ouvert sur le ciel', 'Côté croissant', 'Derrière la pleine lune', 'Le passage du méridien', 'L’étoile filante', 'Le contrepoids',
    'Les trois cadrans', 'La conjonction', 'Lampes éteintes, étoiles allumées'],
  ['board-200', 'Une poignée pour deux', 'Deux sangles', 'Le volet se lève'],
  ['loop-1', 'Le premier échange', 'Trois couleurs en route'],
  ['loop-31', 'Moitié-moitié'],
  ['loop-39', 'Charges profondes'],
  ['loop-41', 'Creuser jusqu’à la cabine', 'Toutes les files pleines', 'Petites charges', 'De l’orange sur la route', 'Quatre quais', 'Cinq couleurs, six camions',
    'Deux tronçons chacun', 'L’heure de pointe'],
  ['loop-50', 'Quatre files pleines', 'Côte à côte', 'Route vide, plan plein', 'Trafic du soir', 'Après la pointe', 'Trois de profondeur', 'Huit camions',
    'Embouteillage', 'Une longue file', 'Deux longues files', 'Six et cinq', 'Départ chargé', 'Huit sur trois', 'Trois partout', 'Circulation fluide',
    'Un camion noir', 'Longue et courte', 'Cour pleine', 'Route dégagée', 'Flux régulier', 'Anneau vide, dix camions', 'Neuf camions', 'Files profondes',
    'Deux profondes, une courte', 'Encore du noir', 'Six couleurs sur la route', 'Long trajet', 'Neuf en route', 'Le long retour', 'Une voie libre',
    'Entre deux arrêts', 'Déverrouiller le convoi', 'La rocade', 'Un point de passage', 'Attendre le feu vert', 'Files pleines', 'Le rond-point',
    'Le trafic de transit', 'Un passage dégagé', 'Encore un tour', 'Benne contre benne', 'Carrefour serré', 'Dans le bon ordre', 'Un peu de place',
    'La dernière approche', 'Petite benne, grand travail', 'Terminer le convoi', 'La petite benne', 'Le croisement', 'La voie de fret', 'Le ballet des quais',
    'Le port d’escale', 'De quai en quai', 'La pause du bac', 'L’express des îles', 'Le pont du port', 'Le grand convoi', 'Le terre-plein', 'Une benne courte à quai',
    'La route côtière', 'Trafic au port', 'Ridelles attelées', 'La course au bac', 'Le convoi en tandem', 'Le voyage de retour', 'La navette de la crique',
    'Le retour du convoi',
    'La luge courte', 'Une place dans la congère', 'Bloqués par la neige', 'La longue descente', 'Liés sur la glace',
    'Dégager la petite benne', 'Le refuge à mi-pente', 'Détacher la petite', 'Deux rafales', 'Par la porte blanche', 'En attendant la nuit',
    'La face cachée', 'La troisième lumière', 'Deux petits satellites', 'Rendez-vous en orbite', 'L’éclipse', 'Une petite étincelle',
    'La grille de l’observatoire', 'Larguer la grande', 'La dernière orbite'],
  ['loop-200', 'Ouvrir le verrou'],
  ['tube-1', 'Un peu de place'],
  ['tube-31', 'Petit mélange', 'Aller-retour'],
  ['tube-37', 'La voie étroite', 'Un seul tube libre', 'Attention au tube libre', 'Quatre couleurs, un tube libre', 'Pas de seconde chance', 'Prévoir le tube vide',
    'Cinq de haut', 'De l’orange dans les tubes'],
  ['tube-46', 'Le dernier tube libre', 'Tubes hauts', 'Court et prudent', 'Cinq et un', 'La place éparpillée', 'Vertigineux', 'À moitié pleins', 'Six de haut',
    'Cinq sur cinq', 'Cinq en hauteur', 'Court et vif', 'Place dispersée', 'Pause à moitié', 'Du noir dans les tubes', 'Sept à moitié', 'Casse-tête à cinq',
    'Noir et libre', 'Du noir, en douceur', 'Cinq et une place', 'Un faux pas', 'Tour de cinq', 'Six couleurs', 'Respiration', 'Haut et long', 'Sur huit tubes',
    'Éparpillement serré', 'Trois en hauteur', 'Noir et cinq de haut', 'Fin des quarante', 'Voir plus loin', 'L’enjeu monte', 'Trouver l’ouverture', 'Un peu d’air',
    'Garder une couleur libre', 'Gagner la réserve', 'De l’ordre dans les couches', 'Un mélange tranquille', 'Un verrou plus haut', 'Couleurs croisées',
    'Un passage étroit', 'La prochaine ouverture', 'Prenez votre temps', 'La réserve partagée', 'Choisir en profondeur', 'Chaque place compte',
    'Quatre sous le capuchon', 'Un moment de répit', 'Au-delà de soixante', 'La coupelle qui se referme', 'Sans retour', 'Une seule fois', 'Large et calme',
    'À l’étroit', 'Huit à ranger', 'Six couleurs, un seul vide', 'De nouveau sous le couvercle', 'Une pause', 'Quatre et une coupelle', 'Trente à trier',
    'Cinq sans marge', 'Quatre grandes piles', 'Reprendre son souffle', 'Le couvercle patient', 'Coupelle et couvercle', 'Six par cinq',
    'Grands tubes, petite coupelle', 'Avant la dernière', 'Au-delà de quatre-vingts',
    'Première neige', 'La crête étroite', 'Dégager le cairn', 'Le loquet gelé', 'Poche de neige', 'Trop tôt au sommet', 'Avant l’avalanche',
    'Vent de travers', 'Deux glaçons', 'L’abri prêté', 'Étoiles jumelles', 'L’obturateur et la lentille', 'Le petit cadran', 'Deux lunes',
    'L’oculaire', 'Fausse aurore', 'La constellation emmêlée', 'La clé du dôme', 'L’étoile du soir', 'Dernière lueur à la tour'],
  ['tube-200', 'La réserve sous couvercle'],
].flatMap(([first, ...titles]) => numbered(first!, titles))), ...(import.meta.env?.DEV ? BANK_TITLES : {}) };
export const levelTitle = (id: string, english: string): string => t(english, frenchTitles[id] ?? english);
