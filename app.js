(function () {
  'use strict';
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(() => {});
  const espace = window.Cercle.ouvrir();
  if (!espace) return;
  const CLE = 'mes-lectures.livres' + espace.suffixe;
  const CLE_SUPPRIMES = 'mes-lectures.supprimes' + espace.suffixe;
  const CLE_SAUVEGARDE = 'mes-lectures.derniere-sauvegarde' + espace.suffixe;
  const $ = (id) => document.getElementById(id);
  const normal = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/œ/gi, 'oe').toLowerCase();
  const compare = new Intl.Collator('fr', { sensitivity: 'base', numeric: true }).compare;
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  const nouvelId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

  function element(nom, classe, texte) {
    const e = document.createElement(nom);
    if (classe) e.className = classe;
    if (texte !== undefined) e.textContent = texte;
    return e;
  }
  function aujourdhui() {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  }
  function dateFr(iso, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
    return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', options);
  }

  /* ---------- Données ---------- */
  function valider(b) {
    if (!b || typeof b !== 'object' || typeof b.titre !== 'string' || !b.titre.trim()) return null;
    const texte = (v) => typeof v === 'string' ? v : '';
    const date = texte(b.date);
    const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(new Date(date + 'T12:00:00'));
    return {
      categorie: ['Fiction','Non-fiction'].includes(b.categorie) ? b.categorie : '',
      edition: texte(b.edition), image: imageSure(texte(b.image)),
      support: ['Film','Article'].includes(b.support) ? b.support : 'Livre', id: texte(b.id), titre: b.titre.trim(), auteur: texte(b.auteur).trim(),
      date: dateOk ? date : '',
      note: Number.isInteger(b.note) && b.note >= 0 && b.note <= 5 ? b.note : null,
      commentaire: texte(b.commentaire),
      journal: (Array.isArray(b.journal) ? b.journal : [])
        .filter(n => n && texte(n.id) && texte(n.texte).trim() && !isNaN(Date.parse(texte(n.date))))
        .map(n => ({id: n.id, texte: n.texte, page: texte(n.page), date: n.date, modifie: isNaN(Date.parse(texte(n.modifie))) ? '' : n.modifie})),
      citations: Array.isArray(b.citations) ? b.citations.filter((c) => typeof c === 'string' && c.trim()) : [],
      modifie: isNaN(Date.parse(texte(b.modifie))) ? '' : b.modifie
    };
  }

  function lire() {
    let brut = null;
    try { brut = localStorage.getItem(CLE); } catch { return []; }
    if (!brut) return [];
    try {
      const liste = JSON.parse(brut);
      if (!Array.isArray(liste)) throw new Error('format');
      return liste.map(valider).filter(Boolean);
    } catch {
      // Données illisibles : on garde une copie avant toute nouvelle écriture.
      try { localStorage.setItem(CLE + '.illisible', brut); } catch { /* plus de place */ }
      return [];
    }
  }

  let livres = lire();

  function ecrire(liste, envoyer = true) {
    try {
      localStorage.setItem(CLE, JSON.stringify(liste));
    } catch {
      return false;
    }
    livres = liste;
    if (envoyer) sync.bientot();
    return true;
  }
  // Toujours plus récent que la version remplacée, même si l'horloge de l'appareil retarde.
  const maintenantApres = (avant) => new Date(Math.max(Date.now(), (Date.parse(avant) || 0) + 1)).toISOString();

  // Trace des suppressions, pour les transmettre aux autres appareils : { livres: {id: ms}, notes: {id: ms} }
  function lireMorts() {
    let m = null;
    try { m = JSON.parse(localStorage.getItem(CLE_SUPPRIMES)); } catch { /* illisible : on repart de zéro */ }
    return { livres: { ...m?.livres }, notes: { ...m?.notes } };
  }
  function ecrireMorts(m) {
    try { localStorage.setItem(CLE_SUPPRIMES, JSON.stringify(m)); return true; } catch { return false; }
  }

  const sync = window.Sync.creer({
    lire: () => { livres = lire(); return { livres, morts: lireMorts() }; },
    ecrire: (f) => {
      const avant = JSON.stringify(livres);
      const liste = f.livres.map(valider).filter(Boolean);
      if (!ecrireMorts(f.morts) || !ecrire(liste, false)) return false;
      if (JSON.stringify(liste) !== avant) afficher();
      return true;
    },
    surEtat: montrerSync
  });
  window.Cercle.reglages(sync);
  const ECHEC = 'Enregistrement impossible : le navigateur refuse de stocker les données (navigation privée ou mémoire pleine).';

  /* ---------- Liste ---------- */
  const ouverts = new Set();

  function horodatage(n) {
    return new Date(n.date).toLocaleString('fr-FR', {dateStyle:'medium', timeStyle:'short'})
      + (n.page ? ' · p. ' + n.page : '');
  }

  let vue = 'carnet', selection = '', rechercheId = 0;
  const film = () => vue === 'cinema';
  const etat = b => b.date ? (b.support === 'Film' ? 'Vu' : 'Terminé') : (b.support === 'Film' ? 'À voir' : 'En cours');
  function changer(nom) {
    vue = nom;
    selection = '';
    document.body.dataset.vue = vue;
    document.querySelectorAll('nav button').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.vue === vue)));
    document.querySelector('.entete h1').textContent = {carnet:'Mes lectures', bibliotheque:'Bibliothèque', cinema:'Cinéma'}[vue];
    $('nouveau').setAttribute('aria-label',film()?'Ajouter un film':'Ajouter une lecture');
    $('tri').value='date';
    window.scrollTo(0,0);
    $('projection').hidden = !film();
    $('etat').replaceChildren(...(film() ? ['Tous les films','À voir','Vus'] : ['Tous les états','En cours','Terminés']).map((label,i)=>new Option(label,String(i))));
    $('genre').value = $('recherche').value = '';
    $('recherche').placeholder = film() ? 'Rechercher…' : 'Rechercher…';
    document.querySelectorAll('[data-action=plaud],.paysage').forEach(el=>el.toggleAttribute('hidden',film()));
    document.querySelector('#vide [data-action=ajouter]').textContent = film() ? 'Ajouter un film' : 'Ajouter une lecture';
    afficher();
  }
  document.querySelectorAll('nav button').forEach(el=>el.onclick=()=>changer(el.dataset.vue));
  $('etat').onchange = $('genre').onchange = () => {selection=''; afficher();};

  function imageSure(src) {
    try {
      const url = new URL(src);
      if (url.protocol==='https:' && !url.username && !url.password) return url.href;
    } catch {}
    return '';
  }
  function couverture(b) {
    const dos = element('span','dos',b.titre.slice(0,1).toUpperCase());
    dos.setAttribute('aria-hidden','true');
    dos.style.setProperty('--teinte', ['#234f47','#944a38','#374c69','#795932'][b.titre.length % 4]);
    if (imageSure(b.image)) {
      const img = element('img');
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => img.remove();
      img.src = b.image;
      dos.append(img);
    }
    return dos;
  }
  function vignette(b) {
    const li = element('li');
    const bouton = element('button','vignette');
    bouton.append(couverture(b),element('strong','titre',b.titre),element('span','auteur',b.auteur),
      element('span','legende',[etat(b),b.categorie].filter(Boolean).join(' · ')));
    bouton.onclick = () => {
      selection=b.id;
      ouverts.add(b.id);
      afficher();
      $('retour').focus();
      $('retour').scrollIntoView({block:'nearest'});
    };
    li.append(bouton);
    return li;
  }

  function adapterFormulaire() {
    const cinema=$('support').value==='Film';
    $('credit').textContent=cinema?'Réalisation':'Auteur';
    $('edition-label').textContent=cinema?'Année de sortie':'Éditeur ou ISBN';
    $('quand').textContent=cinema?'Vu le · vide si à voir':'Date de fin · vide si en cours';
    $('f-page').parentElement.hidden=cinema;
    $('chercher-label').textContent=cinema?'Affiche du film':'Couverture de l’édition';
    $('source').textContent=cinema?'Recherche par titre sur Cinemeta. Vérifie l’année avant de choisir.':'Recherche par titre et auteur sur Open Library. Précise l’ISBN pour cibler ton édition.';
    $('message-images').textContent='';
    $('images').replaceChildren();
    rechercheId++;
  }
  $('support').onchange=()=>{
    $('image').value=$('edition').value=$('f-page').value='';
    adapterFormulaire();
  };

  async function catalogue(url) {
    const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
    if(!r.ok) throw Error();
    return r.json();
  }
  function classer(sujets=[]) {
    const genres=sujets.map(s=>normal(String(s)));
    const oui=genres.some(s=>/^(fiction|novel|novels|roman|romans|science fiction|historical fiction|fantasy fiction)$/.test(s));
    const non=genres.some(s=>/^(non[- ]?fiction|biography|autobiography|essays|essais|biographie|memoirs)$/.test(s));
    return oui===non?'':oui?'Fiction':'Non-fiction';
  }
  const isbnDe=s=>s.replace(/[ -]/g,'').match(/^(?:97[89]\d{10}|\d{9}[\dX])$/i)?.[0];
  const parISBN=id=>'https://covers.openlibrary.org/b/isbn/'+encodeURIComponent(id)+'-L.jpg?default=false';
  const parImage=id=>'https://covers.openlibrary.org/b/id/'+Number(id)+'-L.jpg?default=false';
  async function suggestions(b) {
    if(!b.titre) return [];
    if(b.support==='Film'){
      const d=await catalogue('https://v3-cinemeta.strem.io/catalog/movie/top/search='+encodeURIComponent(b.titre)+'.json');
      return d.metas.filter(x=>x.poster && (!b.edition || x.releaseInfo===b.edition)).slice(0,8)
        .map(x=>({titre:x.name,edition:x.releaseInfo,image:x.poster}));
    }
    const isbn=isbnDe(b.edition.split(' · ').at(-1));
    if(isbn) {
      const e=await catalogue('https://openlibrary.org/isbn/'+isbn+'.json').catch(()=>({}));
      return [{titre:e.title||b.titre,edition:[e.publishers?.[0],isbn].filter(Boolean).join(' · '),image:e.covers?.[0]?parImage(e.covers[0]):parISBN(isbn)}];
    }
    const params=new URLSearchParams({title:b.titre,fields:'key,title,author_name,cover_i,subject',limit:'5'});
    if(b.auteur) params.set('author',b.auteur);
    const d=await catalogue('https://openlibrary.org/search.json?'+params);
    const choix=[];
    for(const x of d.docs){
      if(!/^\/works\/OL\d+W$/.test(x.key))continue;
      const categorie=classer(x.subject);
      if(b.edition || !x.cover_i){
        const editions=await catalogue('https://openlibrary.org'+x.key+'/editions.json?limit=100').catch(()=>({entries:[]}));
        for(const e of editions.entries){
          const ed=e.publishers?.[0]||'';
          if(b.edition && !normal(ed).includes(normal(b.edition)))continue;
          const numero=e.isbn_13?.[0]||e.isbn_10?.[0];
          const image=e.covers?.[0]>0?parImage(e.covers[0]):numero?parISBN(numero):'';
          if(image)choix.push({titre:e.title,edition:[ed,numero||e.publish_date].filter(Boolean).join(' · '),categorie,image,auteur:x.author_name?.[0]});
          if(choix.length>=8)break;
        }
      } else choix.push({titre:x.title,edition:'',categorie,image:parImage(x.cover_i),auteur:x.author_name?.[0]});
      if(choix.length>=8 || b.edition && choix.length)break;
    }
    return choix;
  }
  $('chercher').onclick=async()=>{
    const b=lireFiche(), id=++rechercheId;
    const message=$('message-images');
    $('images').replaceChildren();
    if(!b.titre){message.textContent='Indique d’abord un titre.';return;}
    message.textContent='Recherche…';
    try {
      const resultat=await suggestions(b);
      if(id!==rechercheId)return;
      message.textContent=resultat.length?'Choisis un visuel.':'Aucun résultat. Essaie le titre original, un ISBN ou un lien direct.';
      for(const x of resultat){
        const btn=element('button','choix-image');
        btn.type='button';
        btn.append(couverture(x),element('span','',[x.titre,x.auteur,x.edition].filter(Boolean).join(' · ')));
        btn.onclick=()=>{
          $('image').value=x.image;
          if(x.edition)$('edition').value=x.edition;
          if(x.categorie && !$('categorie').value)$('categorie').value=x.categorie;
          if(x.auteur && !$('f-auteur').value)$('f-auteur').value=x.auteur;
          message.textContent='Visuel sélectionné. Enregistre la fiche pour le conserver.';
          $('images').replaceChildren(btn);
        };
        $('images').append(btn);
      }
    } catch { if(id===rechercheId)message.textContent='Catalogue indisponible. Tu peux conserver la fiche et réessayer plus tard.'; }
  };

  // Recherche séquentielle. Aucune note ni citation ne sort du carnet.
  const essayes = new Set();
  let enRecherche = false;
  async function enrichir() {
    if (enRecherche || !navigator.onLine || document.querySelector('dialog[open]')) return;
    const b = livres.find(x => x.support !== 'Article' && !x.image &&
      (x.support === 'Film' || x.auteur || isbnDe(x.edition)) && !essayes.has(x.id));
    if (!b) return;
    enRecherche = true;
    essayes.add(b.id);
    try {
      const resultats = await suggestions(b);
      const exacts = resultats.filter(x => normal(x.titre) === normal(b.titre) &&
        (b.support === 'Film' || isbnDe(b.edition) || normal(x.auteur || '') === normal(b.auteur)));
      if (exacts.length !== 1) return;
      const x = exacts[0];
      if (!imageSure(x.image)) return;
      const test = new Image();
      test.referrerPolicy = 'no-referrer';
      test.src = x.image;
      await test.decode();
      if (test.naturalWidth < 50 || document.querySelector('dialog[open]')) return;
      const actuel = livres.find(v => v.id === b.id);
      if (!actuel || actuel.image || actuel.modifie !== b.modifie) return;
      const maj = {...actuel, image:x.image, categorie:actuel.categorie || x.categorie || '',
        edition:actuel.edition || x.edition || '', modifie:maintenantApres(actuel.modifie)};
      if (ecrire(livres.map(v=>v.id===b.id?maj:v))) afficher();
    } catch { /* Hors connexion ou référence inconnue, garder la reliure locale. */ }
    finally { setTimeout(()=>{ enRecherche=false; enrichir(); },1300); }
  }
  window.addEventListener('online',enrichir);
  document.addEventListener('close',()=>setTimeout(enrichir,500),true);

  // Le préfixe réservé de l'identifiant conserve la provenance, même hors connexion.
  const origineIA = (n) => ({chatgpt: 'ChatGPT', claude: 'Claude'}[/^ref:retour-ia:(chatgpt|claude):/.exec(n.id)?.[1]] || '');
  const estSynthese = (n) => n.id.startsWith('ref:synthese-personnelle:');
  const estPersonnelle = (n) => !origineIA(n) && !estSynthese(n);
  function carte(b) {
    const li = element('li');
    const details = element('details');
    details.open = ouverts.has(b.id);
    details.addEventListener('toggle', () => details.open ? ouverts.add(b.id) : ouverts.delete(b.id));
    const s = element('summary');
    const dos = couverture(b);
    s.append(dos, element('span', 'titre', b.titre));
    const etoiles = element('span', 'etoiles', b.note === null ? '' : '★'.repeat(b.note) + '☆'.repeat(5 - b.note));
    if (b.note !== null) { etoiles.setAttribute('role', 'img'); etoiles.setAttribute('aria-label', `${b.note} sur 5`); }
    s.append(etoiles, element('span', 'auteur', b.auteur || b.support), element('span', 'date', b.date ? dateFr(b.date) : b.categorie || b.support || 'Livre'));
    const c = element('div', 'contenu');
    const ajouter = element('button', 'bouton principal', '＋ Ajouter une note');
    ajouter.type = 'button';
    ajouter.onclick = () => {
      ouvrirFiche(b, b.id);
      $('fiche-titre').textContent = b.titre;
      $('f-commentaire').focus();
      $('f-commentaire').scrollIntoView({block:'center'});
    };
    const info=[b.categorie,b.edition,etat(b)].filter(Boolean);
    c.append(element('p','discret',info.join(' · ')),ajouter);
    const terminer=element('button','bouton',b.date ? (film()?'Remettre à voir':'Reprendre la lecture') : (film()?'Vu aujourd’hui':'Terminé aujourd’hui'));
    terminer.onclick=()=>{
      const maj={...b,date:b.date?'':aujourdhui(),modifie:maintenantApres(b.modifie)};
      if(!ecrire(livres.map(x=>x.id===b.id?maj:x)))return annoncer(ECHEC);
      selection='';
      afficher();
      annoncer(etat(maj));
    };
    c.append(terminer);
    for (const n of b.journal.filter(estPersonnelle)) {
      const entree = element('article', 'entree');
      entree.append(element('p', 'discret', horodatage(n)), element('p', 'commentaire', n.texte), actionsNote(b, n));
      c.append(entree);
    }
    if (b.commentaire) {
      const entree = element('article', 'entree');
      entree.append(element('p', 'discret', 'Note antérieure · sans date'), element('p', 'commentaire', b.commentaire), actionsNote(b, null));
      c.append(entree);
    }
    b.citations.forEach((q) => {
      const bq = element('blockquote');
      bq.append(element('span', '', `« ${q} »`));
      c.append(bq);
    });
    if (!b.journal.some(estPersonnelle) && !b.commentaire && !b.citations.length) c.append(element('p', 'discret', 'Pas encore de note ni de citation.'));
    if (b.support !== 'Article' && (b.date || b.journal.some(estSynthese))) {
      const section = element('section', 'synthese-personnelle');
      section.append(element('h3', '', 'Ma synthèse personnelle'), element('p', 'discret', 'Mes réflexions, mises en forme avec l’aide de l’IA.'));
      const syntheses = b.journal.filter(estSynthese).slice().sort((a, z) => Date.parse(z.date) - Date.parse(a.date));
      const afficherSynthese = n => {
        const entree = element('article', 'entree');
        entree.append(element('p', 'discret', horodatage(n)), element('p', 'commentaire', n.texte), actionsNote(b, n));
        return entree;
      };
      if (!syntheses.length) section.append(element('p','discret','Aucune synthèse rédigée.'));
      else section.append(afficherSynthese(syntheses[0]));
      if (syntheses.length > 1) {
        const historique = element('details', 'historique-synthese');
        historique.append(element('summary', '', 'Versions précédentes'));
        for (const n of syntheses.slice(1)) historique.append(afficherSynthese(n));
        section.append(historique);
      }
      c.append(section);
    }
    if (b.support !== 'Article') {
      const section = element('section', 'regards-ia');
      section.append(element('h3', '', 'Regards IA'));
      const retours = b.journal.filter(n => origineIA(n));
      if (!retours.length) section.append(element('p', 'discret', 'Aucune analyse IA ajoutée.'));
      for (const n of retours) {
        const entree = element('article', 'entree retour-ia');
        entree.append(element('p', 'origine-ia', origineIA(n)),
          element('p', 'discret', horodatage(n)), element('p', 'commentaire', n.texte), actionsNote(b, n));
        section.append(entree);
      }
      c.append(section);
    }
    const r = element('div', 'rangee');
    const modifier = element('button', 'bouton', 'Modifier');
    const supprimer = element('button', 'bouton danger', 'Supprimer');
    modifier.type = supprimer.type = 'button';
    modifier.setAttribute('aria-label', `Modifier ${b.titre}`);
    supprimer.setAttribute('aria-label', `Supprimer ${b.titre}`);
    modifier.onclick = () => ouvrirFiche(b, b.id);
    supprimer.onclick = () => supprimerLivre(b);
    r.append(modifier, supprimer);
    c.append(r);
    details.append(s, c);
    li.append(details);
    return li;
  }

  function afficher() {
    const mots = normal($('recherche').value).split(/\s+/).filter(Boolean);
    const tri = $('tri').value;
    const fonds=livres.filter(b=>(b.support==='Film')===film() && (vue!=='carnet'||!b.date));
    const trouves = fonds.filter((b) => {
      if($('etat').value==='1' && b.date || $('etat').value==='2' && !b.date)return false;
      if($('genre').value && $('genre').value!==(b.categorie||'inconnu'))return false;
      const texte = normal([b.titre, b.auteur, b.edition, b.categorie, b.commentaire, ...b.journal.map(n => n.texte + ' ' + n.page), ...b.citations].join(' '));
      return mots.every((m) => texte.includes(m));
    });
    const parDate = (a, b) => Number(!!a.date) - Number(!!b.date) || b.date.localeCompare(a.date) || compare(a.titre, b.titre);
    trouves.sort({
      date: parDate,
      note: (a, b) => (b.note ?? -1) - (a.note ?? -1) || parDate(a, b),
      titre: (a, b) => compare(a.titre, b.titre),
      auteur: (a, b) => !a.auteur - !b.auteur || compare(a.auteur, b.auteur) || compare(a.titre, b.titre)
    }[tri]);

    const vide = !fonds.length;
    const unite=film()?'film':'lecture';
    const detail=trouves.find(b=>b.id===selection);
    $('vide').hidden=!vide;
    $('outils').hidden=vide || vue==='carnet';
    $('filtres').hidden=vide || vue==='carnet';
    document.querySelector('#vide h2').textContent=film()?'Première séance':vue==='carnet' && livres.some(b=>b.support!=='Film')?'Aucune lecture en cours':'Ta première lecture';
    document.querySelector('#vide p').textContent=film()?'Garde une trace des films à voir et de tes impressions après la séance.':'Ajoute un livre ou un article. Retrouve toutes tes fiches dans la bibliothèque.';
    $('resume').textContent=pluriel(fonds.length,unite);
    $('resultats').textContent=vide?'':!trouves.length?'Aucun résultat avec ces filtres.':mots.length?pluriel(trouves.length,unite):'';

    const groupes = new Map();
    (detail?[detail]:trouves).forEach((b) => {
      const g = !detail && tri === 'date' ? (b.date.slice(0, 4) || (film()?'À voir':'En cours')) : '';
      if (!groupes.has(g)) groupes.set(g, []);
      groupes.get(g).push(b);
    });
    const morceaux = [];
    groupes.forEach((liste, g) => {
      if (g) {
        const entete = element('div', 'annee');
        entete.append(element('h2', '', g), element('span', 'discret', pluriel(liste.length, unite)));
        morceaux.push(entete);
      }
      if(detail){
        const retour=element('button','lien',film()?'‹ Tous les films':'‹ Bibliothèque');
        retour.id='retour';
        retour.onclick=()=>{selection='';afficher();};
        morceaux.push(retour);
      }
      const grille=vue!=='carnet' && !detail;
      const ul = element('ul', grille?'grille':'livres');
      ul.append(...liste.map(grille?vignette:carte));
      morceaux.push(ul);
    });
    $('liste').replaceChildren(...morceaux);
    setTimeout(enrichir,250);
    $('auteurs').replaceChildren(...[...new Set(livres.map((b) => b.auteur).filter(Boolean))].sort(compare).map((a) => {
      const o = element('option'); o.value = a; return o;
    }));
  }

  let minuterie;
  function annoncer(texte) {
    clearTimeout(minuterie);
    $('annonce').textContent = texte;
    minuterie = setTimeout(() => { $('annonce').textContent = ''; }, 4000);
  }

  function confirmer(question, detail, oui, non) {
    const d = $('confirmation');
    $('confirmation-texte').textContent = question;
    $('confirmation-detail').textContent = detail;
    $('confirmation-oui').textContent = oui;
    $('confirmation-non').textContent = non;
    d.returnValue = '';
    d.showModal();
    return new Promise((fin) => d.addEventListener('close', () => fin(d.returnValue === 'oui'), { once: true }));
  }
  $('confirmation-oui').onclick = () => $('confirmation').close('oui');
  $('confirmation-non').onclick = () => $('confirmation').close('');

  async function supprimerLivre(b) {
    if (!await confirmer(`Supprimer « ${b.titre} » ?`, 'Les notes et les citations seront aussi effacées, sur tous tes appareils synchronisés.', 'Supprimer', 'Garder')) return;
    const actuel = livres.find((x) => x.id === b.id);
    if (!actuel) return;
    const morts = lireMorts();
    morts.livres[b.id] = Date.parse(maintenantApres(actuel.modifie));
    if (!ecrireMorts(morts) || !ecrire(livres.filter((x) => x.id !== b.id))) { annoncer(ECHEC); return; }
    afficher();
    annoncer('Lecture supprimée');
  }

  /* ---------- Notes enregistrées ---------- */
  // Une note vaut null quand il s'agit de l'ancien commentaire sans date.
  let noteEditee = null;

  function actionsNote(b, n) {
    const rang = element('div', 'actions-note');
    [['Modifier', () => ouvrirNote(b, n)], ['Supprimer', () => supprimerNote(b, n)]].forEach(([mot, action]) => {
      const bouton = element('button', 'lien', mot);
      bouton.type = 'button';
      bouton.setAttribute('aria-label', `${mot} la note ${n ? 'du ' + horodatage(n) : 'sans date'}`);
      bouton.onclick = action;
      rang.append(bouton);
    });
    return rang;
  }

  function ouvrirNote(b, n) {
    noteEditee = { livre: b.id, note: n?.id ?? null, texte: n ? n.texte : b.commentaire, page: n?.page ?? '' };
    $('n-texte').value = noteEditee.texte;
    $('n-page').value = noteEditee.page;
    $('n-page').closest('label').hidden = !n || !estPersonnelle(n) || b.support==='Film';
    $('n-erreur').textContent = '';
    $('edition-note').showModal();
  }

  // Applique un changement à une seule note, sur la version actuelle de la lecture.
  function changerNote(idLivre, idNote, changement) {
    const actuel = livres.find((x) => x.id === idLivre);
    if (!actuel || (idNote && !actuel.journal.some((n) => n.id === idNote))) return 'Cette note a été supprimée sur un autre appareil. Copie ton texte avant de fermer.';
    const morts = lireMorts();
    let nouveauLivre;
    if (!idNote) {
      nouveauLivre = { ...actuel, commentaire: changement ? changement.texte : '', modifie: maintenantApres(actuel.modifie) };
    } else {
      const n = actuel.journal.find((x) => x.id === idNote);
      const modifie = maintenantApres(n.modifie || n.date);
      if (!changement) morts.notes[idNote] = Date.parse(modifie);
      nouveauLivre = { ...actuel, journal: changement
        ? actuel.journal.map((x) => x.id === idNote ? { ...x, ...changement, modifie } : x)
        : actuel.journal.filter((x) => x.id !== idNote) };
    }
    if (!ecrireMorts(morts) || !ecrire(livres.map((x) => x.id === idLivre ? nouveauLivre : x))) return ECHEC;
    afficher();
    return '';
  }

  async function supprimerNote(b, n) {
    if (!await confirmer('Supprimer cette note ?', 'Elle sera effacée sur tous tes appareils synchronisés.', 'Supprimer', 'Garder')) return;
    annoncer(changerNote(b.id, n?.id ?? null, null) || 'Note supprimée');
  }

  $('form-note').addEventListener('submit', (e) => {
    e.preventDefault();
    const texte = $('n-texte').value.trim();
    if (!texte) { $('n-erreur').textContent = 'La note est vide. Écris quelque chose, ou annule puis supprime-la.'; return; }
    const erreur = changerNote(noteEditee.livre, noteEditee.note, { texte, page: $('n-page').value.trim() });
    if (erreur) { $('n-erreur').textContent = erreur; return; }
    $('edition-note').close();
    annoncer('Note modifiée');
  });
  async function quitterNote() {
    if (($('n-texte').value !== noteEditee.texte || $('n-page').value !== noteEditee.page) &&
      !await confirmer('Quitter sans enregistrer ?', 'Ta modification sera perdue.', 'Quitter', 'Continuer')) return;
    $('edition-note').close();
  }
  $('n-annuler').onclick = quitterNote;
  $('edition-note').addEventListener('cancel', (e) => { if (e.target === $('edition-note')) { e.preventDefault(); quitterNote(); } });

  /* ---------- Fiche ---------- */
  let idEdite = null;
  let etatInitial = '';

  ['', 0, 1, 2, 3, 4, 5].forEach((n) => {
    const l = element('label');
    const i = element('input');
    i.type = 'radio'; i.name = 'note'; i.value = String(n);
    l.append(i, element('span', '', n === '' ? 'Aucune' : String(n)));
    $('choix-note').append(l);
  });

  function ajouterCitation(texte = '') {
    const bloc = element('div', 'citation');
    const zone = element('textarea');
    zone.rows = 3; zone.value = texte;
    zone.setAttribute('aria-label', 'Citation');
    const retirer = element('button', 'bouton', 'Retirer');
    retirer.type = 'button';
    retirer.setAttribute('aria-label', 'Retirer cette citation');
    retirer.onclick = () => { bloc.remove(); $('ajouter-citation').focus(); };
    bloc.append(zone, retirer);
    $('citations').append(bloc);
    return zone;
  }
  $('ajouter-citation').onclick = () => ajouterCitation().focus();

  function lireFiche() {
    const note = document.querySelector('input[name=note]:checked').value;
    return {
      categorie: $('categorie').value, edition: $('edition').value.trim(), image: $('image').value.trim(),
      support: $('support').value, titre: $('f-titre').value.trim(), auteur: $('f-auteur').value.trim(), date: $('f-date').value,
      note: note === '' ? null : Number(note), entree: $('f-commentaire').value.trim(), page: $('f-page').value.trim(),
      citations: [...document.querySelectorAll('#citations textarea')].map((t) => t.value.trim()).filter(Boolean)
    };
  }

  function ouvrirFiche(b, id = null, info = '') {
    idEdite = id;
    $('fiche-titre').textContent = id ? 'Modifier la lecture' : 'Ajouter une lecture';
    $('fiche-info').textContent = info;
    $('fiche-info').hidden = !info;
    $('erreur-titre').textContent = '';
    $('support').value = b.support || (film()?'Film':'Livre');
    $('categorie').value=b.categorie||'';
    $('edition').value=b.edition||'';
    $('image').value=b.image||'';
    $('visuels').open=false;
    adapterFormulaire();
    if(film())$('fiche-titre').textContent=id?'Modifier le film':'Ajouter un film';
    $('f-titre').value = b.titre; $('f-auteur').value = b.auteur; $('f-date').value = b.date;
    $('f-commentaire').value = id ? '' : b.commentaire;
    $('f-page').value = '';
    document.querySelector(`input[name=note][value="${b.note ?? ''}"]`).checked = true;
    $('citations').replaceChildren();
    b.citations.forEach((c) => ajouterCitation(c));
    // Une fiche venue de Plaud contient déjà du texte à ne pas perdre.
    etatInitial = info ? '' : JSON.stringify(lireFiche());
    $('fiche').showModal();
    $('fiche').scrollTop = 0;
  }
  const nouveau = () => ouvrirFiche({ titre: '', auteur: '', date: '', note: null, commentaire: '', citations: [] });

  async function quitterFiche() {
    if (JSON.stringify(lireFiche()) !== etatInitial &&
      !await confirmer('Quitter sans enregistrer ?', 'Ce que tu viens d’écrire sera perdu.', 'Quitter', 'Continuer la fiche')) return;
    $('fiche').close();
  }
  $('annuler').onclick = quitterFiche;
  $('fiche').addEventListener('cancel', (e) => { if (e.target === $('fiche')) { e.preventDefault(); quitterFiche(); } });

  $('formulaire').addEventListener('submit', (e) => {
    e.preventDefault();
    const b = lireFiche();
    if(b.image && !imageSure(b.image)){
      $('visuels').open=true;
      $('message-images').textContent='Utilise une adresse HTTPS valide.';
      $('image').focus();
      return;
    }
    if (!b.titre) {
      $('erreur-titre').textContent = 'Indique le titre pour l’enregistrer.';
      $('f-titre').focus();
      return;
    }
    const id = idEdite || nouvelId();
    const {entree, page, ...fiche} = b;
    if (page && !entree) {
      $('f-commentaire').setCustomValidity('Ajoute une note pour cette page.');
      $('f-commentaire').reportValidity();
      $('f-commentaire').setCustomValidity('');
      return;
    }
    const avant = livres.find(x => x.id === id);
    if (idEdite && !avant) {
      $('erreur-titre').textContent = 'Cette fiche a été supprimée. Copie ton texte avant de fermer.';
      $('erreur-titre').scrollIntoView();
      return;
    }
    if (avant?.image && !fiche.image) essayes.add(id);
    if (avant && !avant.image && (avant.titre!==fiche.titre || avant.edition!==fiche.edition || avant.auteur!==fiche.auteur)) essayes.delete(id);
    const journal = [...(avant?.journal || [])];
    const modifie = maintenantApres(avant?.modifie);
    if (entree) journal.unshift({id: nouvelId(), texte: entree, date: new Date().toISOString(), page, modifie: ''});
    const complet = {id, ...fiche, journal, commentaire: avant?.commentaire || '', modifie};
    const existe = livres.some((x) => x.id === id);
    if (!ecrire(existe ? livres.map((x) => x.id === id ? complet : x) : [...livres, complet])) {
      $('erreur-titre').textContent = ECHEC;
      $('erreur-titre').scrollIntoView({ block: 'center' });
      return;
    }
    navigator.storage?.persist?.().catch(() => {});
    $('fiche').close();
    if(!idEdite || (b.support==='Film')!==film() || (vue==='carnet' && b.date)){
      changer(b.support==='Film'?'cinema':b.date || vue==='bibliotheque'?'bibliotheque':'carnet');
    }else afficher();
    annoncer(idEdite ? 'Modifications enregistrées' : film()?'Film ajouté':'Lecture ajoutée');
  });

  /* ---------- Plaud ---------- */
  function ouvrirPlaud(texte = '') {
    $('plaud-texte').value = texte;
    $('plaud-fichier').value = '';
    $('plaud-erreur').textContent = '';
    $('plaud').showModal();
  }
  $('plaud-fichier').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    $('plaud-erreur').textContent = '';
    try { $('plaud-texte').value = await f.text(); }
    catch { $('plaud-erreur').textContent = 'Ce fichier n’a pas pu être lu. Copie plutôt le texte depuis Plaud.'; }
  };
  $('plaud-analyser').onclick = () => {
    const texte = $('plaud-texte').value;
    if (!texte.trim()) {
      $('plaud-erreur').textContent = 'Colle d’abord la transcription, ou choisis un fichier.';
      return;
    }
    const { livre, reconnu, suite } = window.Plaud.analyser(texte);
    let info = reconnu ? 'Fiche préparée depuis ta dictée. Vérifie-la avant d’enregistrer.'
      : 'Aucun repère (« Titre », « Auteur »…) n’a été trouvé : tout le texte est dans le commentaire.';
    if (suite) {
      info += ' La dictée contient un autre livre : son texte est à la fin du commentaire, à déplacer dans une autre fiche.';
      livre.commentaire = [livre.commentaire, suite].filter(Boolean).join('\n\n');
    }
    $('plaud').close();
    ouvrirFiche(livre, null, info);
  };

  /* ---------- Export et import ---------- */
  function montrerSauvegarde() {
    let quand = null;
    try { quand = localStorage.getItem(CLE_SAUVEGARDE); } catch { /* stockage bloqué */ }
    $('derniere-sauvegarde').textContent = quand
      ? `Dernière sauvegarde complète : ${new Date(quand).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.`
      : 'Tu n’as pas encore fait de sauvegarde complète.';
    rappelerSauvegarde();
  }

  function rappelerSauvegarde() {
    let quand = null;
    try { quand = localStorage.getItem(CLE_SAUVEGARDE); } catch { /* stockage bloqué */ }
    const depuis = Date.parse(quand) || Math.min(...livres.map((b) => Date.parse(b.modifie) || Date.now()));
    $('rappel').hidden = !livres.length || Date.now() - depuis < 30 * 86400000;
  }

  /* ---------- Synchronisation ---------- */
  function montrerSync({ code, message, quand, email }) {
    const connecte = code !== 'deconnecte';
    if (!connecte && espace.id) { location.reload(); return; }
    const heure = quand ? quand.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
    $('etat-sync').textContent = { 'a-jour': 'Synchronisé', 'en-cours': heure ? 'Synchronisé' : 'Synchronisation…', erreur: 'Synchronisation en attente' }[code] || (message ? 'Reconnexion nécessaire' : 'Sur cet appareil seulement');
    $('sync-connexion').hidden = connecte;
    $('sync-compte').hidden = !connecte;
    $('sync-email').textContent = email;
    $('ou-donnees').textContent = connecte
      ? 'Tes lectures sont enregistrées sur cet appareil et dans ta base privée. Une copie complète reste ici, même sans connexion.'
      : 'Tes lectures sont enregistrées uniquement dans ce navigateur, sur cet appareil. Connecte-toi pour les retrouver partout.';
    $('sync-detail').textContent = message || (code === 'en-cours' ? 'Synchronisation en cours…' : heure ? `Dernière synchronisation à ${heure}.` : '');
  }

  $('sync-connexion').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('s-email').value.trim(), motDePasse = $('s-mdp').value;
    if (!email || !motDePasse) { $('sync-erreur').textContent = 'Saisis ton adresse e-mail et ton mot de passe.'; return; }
    $('sync-erreur').textContent = '';
    $('s-connecter').disabled = true;
    try {
      if (!await confirmer('Ouvrir le carnet en ligne ?', 'Exporte d’abord tes lectures locales pour pouvoir les restaurer dans le compte de ton choix. Aucune fusion automatique.', 'Se connecter', 'Annuler')) return;
      if (await sync.connecter(email, motDePasse, async () => false)) location.reload();
    } catch (err) { $('sync-erreur').textContent = err.message; }
    finally { $('s-connecter').disabled = false; }
  });
  $('sync-maintenant').onclick = () => sync.synchroniser();
  $('sync-quitter').onclick = async () => {
    if (await confirmer('Se déconnecter ?', 'Le carnet sera fermé. Une copie hors ligne restera dans ce navigateur pour ton compte.', 'Se déconnecter', 'Rester connecté')) { document.body.hidden = true; await sync.deconnecter(); location.reload(); }
  };

  async function livrer(nom, type, contenu) {
    const blob = new Blob([contenu], { type });
    // Dans une application installée sur iPhone, le partage est plus fiable que le téléchargement.
    if (navigator.standalone && navigator.canShare) {
      const fichier = new File([blob], nom, { type });
      if (navigator.canShare({ files: [fichier] })) {
        try { await navigator.share({ files: [fichier] }); return true; }
        catch (e) { if (e.name === 'AbortError') return false; }
      }
    }
    const a = element('a');
    a.href = URL.createObjectURL(blob);
    a.download = nom;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return true;
  }

  $('exporter-json').onclick = async () => {
    if (!livres.length) { $('donnees-message').textContent = 'Il n’y a encore aucune fiche à exporter.'; return; }
    const n = livres.length;
    const contenu = JSON.stringify({ application: 'mes-lectures', version: 1, exporte: new Date().toISOString(), livres }, null, 2);
    if (!await livrer(`mes-lectures-${aujourdhui()}.json`, 'application/json', contenu)) return;
    try { localStorage.setItem(CLE_SAUVEGARDE, new Date().toISOString()); } catch { /* sans gravité */ }
    montrerSauvegarde();
    $('donnees-message').textContent = `${pluriel(n, 'fiche')} dans le fichier. Range-le hors de cet appareil.`;
  };

  $('exporter-csv').onclick = async () => {
    if (!livres.length) { $('donnees-message').textContent = 'Il n’y a encore aucune fiche à exporter.'; return; }
    // L'apostrophe empêche Excel d'exécuter un texte comme une formule.
    const cellule = (v) => `"${String(v).replace(/^(?=[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`;
    const lignes = [['Support','Catégorie','Édition ou année','Image', 'Titre', 'Auteur', 'Date de fin', 'Note sur 5', 'Notes', 'Citations', 'Regards IA', 'Synthèse personnelle'],
      ...livres.map((b) => [b.support,b.categorie,b.edition,b.image, b.titre, b.auteur, b.date, b.note ?? '', [...b.journal.filter(estPersonnelle).map(n => horodatage(n) + ' — ' + n.texte), b.commentaire].filter(Boolean).join('\n\n'), b.citations.join('\n\n'), b.journal.filter(n => origineIA(n)).map(n => origineIA(n) + ' · ' + horodatage(n) + ' — ' + n.texte).join('\n\n'), b.journal.filter(estSynthese).map(n => horodatage(n) + ' — ' + n.texte).join('\n\n')])];
    if (await livrer(`mes-lectures-${aujourdhui()}.csv`, 'text/csv', '\uFEFF' + lignes.map((l) => l.map(cellule).join(';')).join('\r\n'))) {
      $('donnees-message').textContent = 'Tableau exporté. Il sert à la lecture : pour restaurer tes fiches, il faut la sauvegarde complète.';
    }
  };

  $('importer').onclick = () => $('fichier-import').click();
  $('fichier-import').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let recus;
    try {
      const d = JSON.parse(await f.text());
      recus = Array.isArray(d) ? d : d.livres;
      if (!Array.isArray(recus)) throw new Error('format');
    } catch {
      $('donnees-message').textContent = 'Ce fichier n’est pas une sauvegarde de Mes lectures. Choisis un fichier dont le nom finit par .json.';
      return;
    }
    const liste = [...livres];
    const morts = lireMorts();
    // Restaurer volontairement un élément supprimé doit l'emporter sur sa suppression.
    const ranimer = (t, mort) => mort === undefined ? t : new Date(Math.max(Date.now(), mort + 1)).toISOString();
    let ajoutes = 0, maj = 0, inchanges = 0, refuses = 0;
    const empreinte = (b) => normal([b.titre, b.auteur, b.date].join('|'));
    recus.forEach((r) => {
      const b = valider(r);
      if (!b) { refuses++; return; }
      b.journal = b.journal.map((n) => ({ ...n, modifie: ranimer(n.modifie, morts.notes[n.id]) }));
      const i = liste.findIndex((x) => b.id ? x.id === b.id : empreinte(x) === empreinte(b));
      if (i < 0) { liste.push({ ...b, id: b.id || nouvelId(), modifie: ranimer(b.modifie || new Date().toISOString(), morts.livres[b.id]) }); ajoutes++; }
      else {
        const actuel = liste[i];
        const recent = b.id && Date.parse(b.modifie) > (Date.parse(actuel.modifie) || 0);
        const notes = new Map(actuel.journal.map(n => [n.id, n]));
        for (const n of b.journal) if (!notes.has(n.id)) notes.set(n.id, n);
        if (!recent && notes.size === actuel.journal.length) { inchanges++; return; }
        const journal = [...notes.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
        liste[i] = {...(recent ? b : actuel), journal};
        maj++;
      }
    });
    if (!ecrire(liste)) { $('donnees-message').textContent = ECHEC; return; }
    afficher();
    $('donnees-message').textContent = `Import terminé. Ajoutés : ${ajoutes}. Mis à jour : ${maj}. Déjà présents : ${inchanges}.` + (refuses ? ` Ignorés car sans titre : ${refuses}.` : '');
  };

  /* ---------- Branchements ---------- */
  document.querySelectorAll('[data-action=ajouter]').forEach((b) => { b.onclick = nouveau; });
  document.querySelectorAll('[data-action=plaud]').forEach((b) => { b.onclick = () => { $('donnees').close(); ouvrirPlaud(); }; });
  document.querySelectorAll('[data-fermer]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
  const ouvrirDonnees = () => { $('donnees-message').textContent = ''; montrerSauvegarde(); $('donnees').showModal(); window.Cercle.actualiser(sync); };
  $('ouvrir-donnees').onclick = $('rappel').onclick = ouvrirDonnees;
  $('recherche').oninput = afficher;
  $('tri').onchange = afficher;
  window.addEventListener('storage', (e) => { if (e.key === CLE || e.key === null) { livres = lire(); afficher(); } });

  changer('carnet');
  rappelerSauvegarde();
  sync.synchroniser();

})();
