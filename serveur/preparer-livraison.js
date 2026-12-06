// Prépare le paquet à remettre à un utilisateur (Documentation/LIVRAISON-POSTE.md) :
//   node serveur/preparer-livraison.js        → livraison/VIGIE-HSE-AAAA-MM-JJ.zip
// Le paquet contient l'application et son lanceur, sans rien de ce qui ne sert qu'au développement :
// ni documentation interne, ni fichiers de démonstration (DATATEST/), ni base, ni ce script.
// Seuls les fichiers suivis par git y entrent : rien de local ne s'y glisse par erreur.
//
// Version nomade, pour une clé USB (rien à installer sur l'ordinateur) :
//   node serveur/preparer-livraison.js --nomade --node <node-vXX-win-x64.zip | node.exe>
//                                             → livraison/VIGIE-HSE-NOMADE-AAAA-MM-JJ.zip
// Même application ; le lanceur, l'outil de restauration et le guide viennent du dossier nomade/ ; node.exe
// (tiré de l'archive binaire officielle de Node.js, https://nodejs.org/dist/) va dans node/. Si SHASUMS256.txt,
// publié à côté de l'archive, est posé à côté d'elle, l'empreinte de l'archive est vérifiée.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execFileSync } = require('child_process');

const RACINE = path.resolve(__dirname, '..');
const GIT = process.platform === 'win32' && fs.existsSync('C:\\Program Files\\Git\\cmd\\git.exe') ? 'C:\\Program Files\\Git\\cmd\\git.exe' : 'git';
const git = (...a) => execFileSync(GIT, a, { cwd: RACINE, encoding: 'utf8' }).trim();
// tar de Windows (10 et plus) lit et écrit un vrai .zip, que l'Explorateur ouvre
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'zip';

const NOMADE = process.argv.includes('--nomade');
const iNode = process.argv.indexOf('--node');
const SOURCE_NODE = iNode > 0 ? process.argv[iNode + 1] : null;
if (NOMADE && (!SOURCE_NODE || !fs.existsSync(SOURCE_NODE))){
  console.error('Version nomade : indiquer l\'archive binaire de Node.js pour Windows (node-vXX-win-x64.zip) ou un node.exe :\n' +
    '  node serveur/preparer-livraison.js --nomade --node <chemin>' + (SOURCE_NODE ? '\nIntrouvable : ' + SOURCE_NODE : ''));
  process.exit(1);
}
if (NOMADE && process.platform !== 'win32'){ console.error('La version nomade se prépare sous Windows (node.exe y est essayé).'); process.exit(1); }

// ce qui part chez l'utilisateur
const GARDER = f =>
  (/^[^/]+\.html$/.test(f)) || f.startsWith('assets/') || f.startsWith('KIT-REPRISE/') ||
  (/^serveur\/[^/]+\.js$/.test(f) && f !== 'serveur/preparer-livraison.js') ||
  f === 'Lancer VIGIE HSE.bat' || f === 'Restaurer une sauvegarde.bat' || f === 'LISEZ-MOI.txt';
// version nomade : ces fichiers du dossier nomade/ remplacent ceux de la racine
const PROPRES_NOMADE = ['Lancer VIGIE HSE.bat', 'Restaurer une sauvegarde.bat', 'LISEZ-MOI.txt'];

const modifies = git('status', '--porcelain').split('\n').filter(Boolean);
if (modifies.length && !process.argv.includes('--brouillon')){
  console.error('Des fichiers ne sont pas commités — commiter d\'abord (ou --brouillon pour un essai) :\n' + modifies.join('\n'));
  process.exit(1);
}
// suivis par git (plus, pour un brouillon, les nouveaux pas encore commités), noms séparés par NUL
const tous = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean);
const fichiers = tous.filter(GARDER);
for (const f of ['Lancer VIGIE HSE.bat', 'Restaurer une sauvegarde.bat', 'LISEZ-MOI.txt', 'serveur/serveur.js', 'serveur/lancer-poste.js', 'serveur/restaurer.js', 'serveur/poste-commun.js', 'login.html', 'assets/stockage.js', 'assets/droits.js', 'assets/marque.js'])
  if (!fichiers.includes(f)) throw new Error('fichier indispensable absent du dépôt : ' + f);
// [fichier du dépôt, chemin dans le paquet]
const copies = fichiers.map(f => [f, f]);
if (NOMADE) for (const f of PROPRES_NOMADE){
  if (!tous.includes('nomade/' + f)) throw new Error('fichier indispensable absent du dépôt : nomade/' + f);
  copies.find(c => c[1] === f)[0] = 'nomade/' + f;
}

const d = new Date(), deux = n => String(n).padStart(2, '0');
const jour = d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate());
const commit = git('rev-parse', '--short', 'HEAD');
const etape = fs.mkdtempSync(path.join(os.tmpdir(), 'vigie-livraison-'));
const dossier = path.join(etape, 'VIGIE-HSE');
for (const [source, cible] of copies){
  const c = path.join(dossier, cible);
  fs.mkdirSync(path.dirname(c), { recursive: true });
  fs.copyFileSync(path.join(RACINE, source), c);
}
let ligneNode = '', nbNode = 0;
if (NOMADE){
  try { ({ ligne: ligneNode, fichiers: nbNode } = nodePortable(SOURCE_NODE, path.join(dossier, 'node'), etape)); }
  catch(e){ fs.rmSync(etape, { recursive: true, force: true }); console.error('Version nomade : ' + e.message); process.exit(1); }
}
fs.writeFileSync(path.join(dossier, 'VERSION.txt'), 'VIGIE HSE' + (NOMADE ? ' (clé USB)' : '') + ' — version du ' + jour + ' (' + commit + ')' +
  (modifies.length ? ' — BROUILLON, fichiers non commités' : '') + '\r\n' + (ligneNode ? ligneNode + '\r\n' : ''));

const sortie = path.join(RACINE, 'livraison');
fs.mkdirSync(sortie, { recursive: true });
// un essai (--brouillon) ne remplace jamais le paquet du jour, même sur un dépôt propre
const zip = path.join(sortie, 'VIGIE-HSE-' + (NOMADE ? 'NOMADE-' : '') + jour + (modifies.length || process.argv.includes('--brouillon') ? '-brouillon' : '') + '.zip');
fs.rmSync(zip, { force: true });
if (process.platform === 'win32') execFileSync(TAR, ['-a', '-c', '-f', zip, '-C', etape, 'VIGIE-HSE']);
else execFileSync('zip', ['-r', '-q', zip, 'VIGIE-HSE'], { cwd: etape });
fs.rmSync(etape, { recursive: true, force: true });
if (ligneNode) console.log(ligneNode);
console.log(copies.length + 1 + nbNode + ' fichiers → ' + zip + ' (' + Math.round(fs.statSync(zip).size / 1024) + ' Ko)');

// node.exe (et sa licence) dans <cible>, depuis l'archive binaire officielle ou un node.exe ; renvoie la ligne de VERSION.txt
function nodePortable(source, cible, travail){
  let exe, licence = null, controle = '';
  if (/\.zip$/i.test(source)){
    const sha = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
    const sommes = path.join(path.dirname(source), 'SHASUMS256.txt');
    if (fs.existsSync(sommes)){
      const ligne = fs.readFileSync(sommes, 'utf8').split(/\r?\n/).find(l => l.trim().endsWith(' ' + path.basename(source)));
      if (!ligne) throw new Error(path.basename(source) + ' n\'est pas dans SHASUMS256.txt');
      if (ligne.trim().split(/\s+/)[0].toLowerCase() !== sha) throw new Error('empreinte de ' + path.basename(source) + ' différente de celle de SHASUMS256.txt : archive abîmée ou modifiée');
      controle = ', empreinte vérifiée avec SHASUMS256.txt';
    } else console.warn('Attention : pas de SHASUMS256.txt à côté de l\'archive, empreinte non vérifiée (SHA-256 ' + sha + ').');
    const deball = path.join(travail, 'node-archive');
    fs.mkdirSync(deball);
    execFileSync(TAR, ['-x', '-f', source, '-C', deball]);
    const racines = [deball].concat(fs.readdirSync(deball, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(deball, e.name)));
    const r = racines.find(x => fs.existsSync(path.join(x, 'node.exe')));
    if (!r) throw new Error('pas de node.exe dans ' + path.basename(source) + ' (il faut l\'archive « Windows Binary (.zip) »)');
    exe = path.join(r, 'node.exe');
    if (fs.existsSync(path.join(r, 'LICENSE'))) licence = path.join(r, 'LICENSE');
  } else if (/(^|[\\/])node\.exe$/i.test(source)){
    exe = source;
    if (fs.existsSync(path.join(path.dirname(source), 'LICENSE'))) licence = path.join(path.dirname(source), 'LICENSE');
  } else throw new Error('--node attend une archive .zip de Node.js ou un node.exe : ' + source);
  const [version, plateforme, arch] = execFileSync(exe, ['-p', 'process.version + " " + process.platform + " " + process.arch'], { encoding: 'utf8' }).trim().split(' ');
  const [maj, min] = version.slice(1).split('.').map(Number);
  if (plateforme !== 'win32') throw new Error('ce Node.js n\'est pas pour Windows (' + plateforme + ')');
  if (arch !== 'x64') throw new Error('il faut la version Windows 64 bits « x64 », qui marche sur tous les PC (ici : ' + arch + ')');
  if (maj < 22 || (maj === 22 && min < 5)) throw new Error('Node.js 22.5 ou plus récent est nécessaire (' + version + ')');
  fs.mkdirSync(cible, { recursive: true });
  fs.copyFileSync(exe, path.join(cible, 'node.exe'));
  if (licence) fs.copyFileSync(licence, path.join(cible, 'LICENSE'));
  else console.warn('Attention : pas de fichier LICENSE de Node.js à joindre (prendre l\'archive officielle).');
  return { ligne: 'Node.js ' + version + ' (Windows ' + arch + ', ' + path.basename(source) + controle + ')', fichiers: licence ? 2 : 1 };
}
