// La version nomade, sur clé USB (Documentation/LIVRAISON-POSTE.md) : paquet préparé avec un Node.js embarqué, tiré
// d'une archive binaire au format officiel (node-vXX-win-x64.zip, empreinte contrôlée par SHASUMS256.txt) ; déballé,
// lancé par son lanceur SANS AUCUN Node.js installé (PATH réduit à Windows), données dans le dossier DONNEES de la clé ;
// la clé changée de lettre (dossier déplacé), puis l'application remplacée sauf DONNEES : rien ne se perd ; l'outil de
// restauration se lance aussi sans Node.js installé.
//   node tests/test-nomade.js [--garder]
// Le Node.js embarqué est celui qui exécute ce test (process.execPath), mis dans une archive au même format que
// l'officielle : ni téléchargement, ni réseau. Le paquet est donc toujours un essai (--brouillon), effacé à la fin :
// il ne remplace jamais un vrai paquet nomade du jour.
'use strict';
const H = require('./harnais-serveur.js');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFileSync, spawnSync } = require('child_process');

const GARDER = process.argv.includes('--garder');
const PORT = 8883;
const ADMIN = ['responsable.hse', 'Essai-nomade-2026'];
const crlf = t => t.includes('\r\n') && !/[^\r]\n/.test(t) && !/^\n/.test(t);
// Windows seul : aucun Node.js installé n'est joignable
const PATH_SANS_NODE = [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32'), process.env.SystemRoot || 'C:\\Windows'].join(';');

(async () => {
  const { verif, fin } = H.bilan('Version nomade');
  if (process.platform !== 'win32'){ console.log('Version nomade : test réservé à Windows.'); process.exit(0); }
  const T = H.dossierTemporaire('nomade');
  let bat = null, zipEssai = null;
  const preparer = (...a) => spawnSync(process.execPath, [path.join(H.DEPOT, 'serveur', 'preparer-livraison.js'), '--nomade', '--brouillon'].concat(a), { encoding: 'utf8' });
  try {
    // 0. une archive au format officiel : node-vX-win-x64/node.exe + LICENSE, et son SHASUMS256.txt
    const nom = 'node-' + process.version + '-win-x64';
    const src = path.join(T, 'source', nom);
    fs.mkdirSync(src, { recursive: true });
    fs.copyFileSync(process.execPath, path.join(src, 'node.exe'));
    fs.writeFileSync(path.join(src, 'LICENSE'), 'Node.js is licensed for use as follows: (licence du test)\n');
    const archives = path.join(T, 'archives'); fs.mkdirSync(archives);
    const archive = path.join(archives, nom + '.zip');
    execFileSync(H.TAR, ['-a', '-c', '-f', archive, '-C', path.dirname(src), nom]);
    const sha = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
    fs.writeFileSync(path.join(archives, 'SHASUMS256.txt'), '0'.repeat(64) + '  node-v0.0.0-win-x64.zip\n' + sha + '  ' + nom + '.zip\n');

    // 1. refus : sans --node, avec une archive dont l'empreinte ne correspond pas
    const sans = preparer();
    verif('refus sans --node, message clair', sans.status === 1 && /archive binaire de Node\.js/.test(sans.stderr), sans.stderr);
    const faux = path.join(T, 'faux'); fs.mkdirSync(faux);
    fs.copyFileSync(archive, path.join(faux, nom + '.zip'));
    fs.writeFileSync(path.join(faux, 'SHASUMS256.txt'), 'f'.repeat(64) + '  ' + nom + '.zip\n');
    const altere = preparer('--node', path.join(faux, nom + '.zip'));
    verif('refus d\'une archive dont l\'empreinte diffère de SHASUMS256.txt', altere.status === 1 && /empreinte/.test(altere.stderr), altere.stderr);

    // 2. le paquet nomade
    const r = preparer('--node', archive);
    const zip = (/→ (.+\.zip) \(/.exec(r.stdout) || [])[1];
    if (zip) zipEssai = zip;
    if (!verif('paquet nomade préparé : ' + (r.stdout || '').trim().split('\n').pop(), r.status === 0 && zip && /VIGIE-HSE-NOMADE-/.test(zip) && fs.existsSync(zip), r.stderr || r.stdout)) return;
    verif('… empreinte de l\'archive vérifiée', /empreinte vérifiée/.test(r.stdout), r.stdout);
    const CLE = path.join(T, 'cle-E');
    const APP = path.join(H.deballer(zip, CLE), 'VIGIE-HSE');
    const fichiers = H.lister(APP);
    verif('node/node.exe et sa licence dans le paquet, ' + fichiers.length + ' fichiers', fichiers.includes('node/node.exe') && fichiers.includes('node/LICENSE') && fs.statSync(path.join(APP, 'node', 'node.exe')).size === fs.statSync(process.execPath).size);
    const intrus = fichiers.filter(f => /^(Documentation|DATATEST|tests|livraison|nomade|DONNEES)\//.test(f) || /\.(md|db)$/.test(f) || f === 'serveur/preparer-livraison.js');
    verif('ni documentation, ni tests, ni dossier nomade/, ni données', !intrus.length, intrus);
    const lire = f => fs.readFileSync(path.join(APP, f), 'utf8');
    verif('lanceur, restauration et guide : ceux de la clé, fins de ligne Windows',
      ['Lancer VIGIE HSE.bat', 'Restaurer une sauvegarde.bat'].every(f => /node\\node\.exe/.test(lire(f)) && /DONNEES/.test(lire(f)) && !/where node/.test(lire(f)))
      && /clé USB/.test(lire('LISEZ-MOI.txt')) && ['Lancer VIGIE HSE.bat', 'Restaurer une sauvegarde.bat', 'LISEZ-MOI.txt'].every(f => crlf(lire(f))));
    verif('VERSION.txt : commit et version de Node.js', lire('VERSION.txt').includes(H.git('rev-parse', '--short', 'HEAD')) && lire('VERSION.txt').includes('Node.js ' + process.version) && /clé USB/.test(lire('VERSION.txt')), lire('VERSION.txt'));
    verif('port 8790 par défaut (pas celui d\'une installation sur le même PC)', /set "PORT=8790"/.test(lire('Lancer VIGIE HSE.bat')));

    // 3. lancé par cmd.exe comme un double-clic, sans Node.js installé
    delete process.env.VIGIE_DOSSIER; delete process.env.VIGIE_BASE; delete process.env.VIGIE_SAUVEGARDES;
    const env = { PATH: PATH_SANS_NODE, PORT: String(PORT), VIGIE_NAVIGATEUR: '0' };
    const lancer = async (app) => {
      bat = H.lancerBat(path.join(app, 'Lancer VIGIE HSE.bat'), { env });
      let ok = false;
      for (let i = 0; i < 80 && !ok; i++){ ok = await H.repond(PORT); if (!ok) await H.sleep(250); }
      return ok;
    };
    const arreter = async () => { const texte = bat.sortie(); H.tuer(bat.proc); await H.attendreFin(bat.proc); bat = null; await H.sleep(300); return texte; };
    const sansNode = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'where node'], { env: Object.assign({}, process.env, env), encoding: 'utf8' });
    verif('(contrôle : aucun Node.js installé joignable dans ce PATH)', sansNode.status !== 0, sansNode.stdout);
    let ok = await lancer(APP);
    verif('« Lancer VIGIE HSE.bat » sans Node.js installé : VIGIE HSE répond', ok, bat.sortie().slice(-600));
    const pot = H.nouveauPot();
    const premiere = ok ? await H.creerPremierCompteParLaPage(PORT, ADMIN[0], ADMIN[1], pot) : {};
    verif('première connexion : compte administrateur créé', !!(premiere.session && premiere.session.user === ADMIN[0]), premiere);
    const d = ok ? await H.donnees(PORT, pot) : {};
    const reg = d.vigie_hse_dataset || { valeur: '[]', revision: 0 };
    const saisie = { id: 'nomade-essai-' + Date.now().toString(36), dateAT: '2026-12-01', typeAtMp: 'Accident de travail', arret: false, joursArret: 0, collectivite: 'Ville', service: 'Voirie & Réseaux', circonstances: 'Saisie du test de la clé.' };
    verif('une saisie enregistrée', ok && await H.ecrire(PORT, pot, 'vigie_hse_dataset', JSON.stringify(JSON.parse(reg.valeur || '[]').concat([saisie])), reg.revision) === 200);
    let texte = await arreter();
    verif('… la fenêtre dit que les données sont sur la clé (DONNEES), sans message technique', /vos données : .*cle-E.*VIGIE-HSE.DONNEES/.test(texte) && !H.MESSAGES_TECHNIQUES.test(texte), texte.slice(-800));
    verif('données dans VIGIE-HSE\\DONNEES, rien ailleurs', fs.existsSync(path.join(APP, 'DONNEES', 'vigie.db')));

    // 4. autre ordinateur : la clé change de lettre (le dossier change de place)
    const CLE2 = path.join(T, 'cle-F');
    fs.renameSync(CLE, CLE2);
    const APP2 = path.join(CLE2, 'VIGIE-HSE');
    ok = await lancer(APP2);
    const pot2 = H.nouveauPot();
    let c = ok ? await H.connecter(PORT, ADMIN[0], ADMIN[1], pot2) : { statut: 0 };
    let d2 = c.statut === 200 ? await H.donnees(PORT, pot2) : {};
    verif('clé changée de lettre : compte et saisie retrouvés', c.statut === 200 && JSON.parse((d2.vigie_hse_dataset || {}).valeur || '[]').some(x => x && x.id === saisie.id), c);
    await arreter();

    // 5. nouvelle version : tout supprimé sauf DONNEES, le nouveau paquet copié à côté (un fichier changé : une autre version)
    for (const e of fs.readdirSync(APP2)) if (e !== 'DONNEES') H.effacer(path.join(APP2, e));
    const neuf = H.deballer(zip, path.join(T, 'neuf'));
    for (const e of fs.readdirSync(path.join(neuf, 'VIGIE-HSE'))) fs.renameSync(path.join(neuf, 'VIGIE-HSE', e), path.join(APP2, e));
    fs.appendFileSync(path.join(APP2, 'assets', 'stockage.js'), '\n// version suivante (test nomade)\n');
    ok = await lancer(APP2);
    const pot3 = H.nouveauPot();
    c = ok ? await H.connecter(PORT, ADMIN[0], ADMIN[1], pot3) : { statut: 0 };
    d2 = c.statut === 200 ? await H.donnees(PORT, pot3) : {};
    verif('application remplacée sauf DONNEES : compte et saisie toujours là', c.statut === 200 && JSON.parse((d2.vigie_hse_dataset || {}).valeur || '[]').some(x => x && x.id === saisie.id), c);
    await arreter();
    const sauv = path.join(APP2, 'DONNEES', 'sauvegardes');
    const copies = fs.existsSync(sauv) ? fs.readdirSync(sauv) : [];
    verif('… une copie « avant mise à jour » prise sur la clé', copies.some(f => /^vigie-avant-mise-a-jour-/.test(f)), copies);

    // 6. l'outil de restauration, sans Node.js installé : il liste les copies de la clé ; Entrée seule n'y touche pas
    const avant = fs.statSync(path.join(APP2, 'DONNEES', 'vigie.db')).mtimeMs;
    const rest = H.lancerBat(path.join(APP2, 'Restaurer une sauvegarde.bat'), { env, entree: '\r\n\r\n' });
    await H.attendreFin(rest.proc, 20000);
    const sortieRest = rest.sortie(); H.tuer(rest.proc);
    verif('« Restaurer une sauvegarde.bat » sans Node.js installé : liste les copies de la clé, sans message technique',
      /avant une nouvelle version/.test(sortieRest) && !H.MESSAGES_TECHNIQUES.test(sortieRest), sortieRest.slice(-800));
    verif('… et, sans choix, ne touche pas aux données', fs.statSync(path.join(APP2, 'DONNEES', 'vigie.db')).mtimeMs === avant);
  } finally {
    if (bat) H.tuer(bat.proc);
    if (zipEssai) fs.rmSync(zipEssai, { force: true });   // le paquet d'essai ne reste pas dans livraison/
    if (GARDER) console.log('dossier de travail gardé : ' + T); else H.effacer(T);
  }
  process.exit(fin() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
