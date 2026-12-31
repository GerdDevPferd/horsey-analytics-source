import sys
STYLE = """<style>
:root{color-scheme:light dark}body{font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:760px;margin:0 auto;padding:28px 20px 60px;color:#1f1f1f;background:#f7f7f5}
@media (prefers-color-scheme:dark){body{color:#e6e6e6;background:#161616}a{color:#7aa7d6}}
h1{font-size:26px;margin:.2em 0}h2{font-size:19px;margin:1.6em 0 .4em}h3{font-size:16px;margin:1.2em 0 .3em}
header{display:flex;align-items:center;gap:12px}header img{width:40px;height:40px}nav{margin:10px 0 18px;font-size:14px}
.lang{border-top:1px solid #ccc;margin-top:40px;padding-top:10px}small{color:#777}
</style>"""
def page(title, en, de, fn):
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · Horsey Analytics</title><link rel="icon" href="./icons/icon.svg" type="image/svg+xml">{STYLE}</head>
<body>
<header><img src="./icons/logo-120.png" alt=""><div><b>Horsey Analytics</b><br><small>Beta</small></div></header>
<nav><a href="./">App</a> · <a href="./privacy.html">Privacy policy</a> · <a href="./terms.html">Terms of use</a> · <a href="#de">Deutsch</a></nav>
{en}
<div class="lang" id="de" lang="de">
{de}
</div>
<p><small>Last updated / Stand: 31 December 2026</small></p>
</body></html>
"""
KONTAKT_EN = "Leon Alscher, e-mail: <a href=\"mailto:KONTAKT\">KONTAKT</a>"
KONTAKT_DE = "Leon Alscher, E-Mail: <a href=\"mailto:KONTAKT\">KONTAKT</a>"

privacy_en = f"""<h1>Privacy policy</h1>
<p><b>In short:</b> Horsey Analytics runs in your browser and needs no account. Your data stays on your device, unless you switch on the sync with your own Google Drive, export repertoires to Lichess or send us feedback. Cloudflare delivers the app and counts page views without cookies. A small function at Cloudflare helps with the Google sign-in and stores nothing. What you write in the feedback form is sent to us by e-mail.</p>
<h2>Who is responsible</h2>
<p>{KONTAKT_EN}</p>
<h2>Data on your device</h2>
<p>Repertoires, learning progress, games, analyses and settings are stored in your browser (IndexedDB, browser file storage, localStorage) or in a folder on your computer that you choose. We cannot see or access this data. You can delete all of it at any time under <i>Settings › Web app › Delete all my data</i>, or by clearing the site data in your browser.</p>
<h2>Hosting</h2>
<p>The app's files are delivered by Cloudflare Pages (Cloudflare, Inc.). When your browser loads the app, Cloudflare processes technical data such as your IP address and the time of the request in order to deliver the files and protect the service. See <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare's privacy policy</a>. The app sets no cookies of its own.</p>
<h2>Page view statistics</h2>
<p>We use Cloudflare Web Analytics to see how often the app is opened. A small script from Cloudflare (static.cloudflareinsights.com) reports the page opened, the referring page, loading times and technical details such as browser type and country. According to <a href="https://www.cloudflare.com/web-analytics/">Cloudflare</a> it uses no cookies or local storage and does not recognise individual visitors by IP address or browser. We only see totals. Your repertoires, games and learning progress are not included. You can block the script with a content blocker; the app works without it.</p>
<h2>Services the app contacts</h2>
<p>Only when you use a feature that needs them, your browser connects directly to:</p>
<ul>
<li><b>Lichess</b> (lichess.org): your public games and those of opponents you look up, opening database, ready-made evaluations of positions, endgame tablebase, and the optional Lichess login. If you export repertoires as a <b>Lichess study</b>, the app uploads their moves and comments to your Lichess account. <a href="https://lichess.org/privacy">Privacy policy</a>.</li>
<li><b>Chess.com</b>: your public games and those of opponents you look up. <a href="https://www.chess.com/legal/privacy">Privacy policy</a>.</li>
<li><b>Wikibooks</b> (Wikimedia): opening explanations. <a href="https://foundation.wikimedia.org/wiki/Policy:Privacy_policy">Privacy policy</a>.</li>
<li><b>GitHub</b> (raw.githubusercontent.com): the list of opening names. <a href="https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement">Privacy statement</a>.</li>
<li><b>Hugging Face</b>: download of the Maia model, once, if you switch Maia on. <a href="https://huggingface.co/privacy">Privacy policy</a>.</li>
<li><b>Google</b>: only if you switch on the sync between PC and phone (next section).</li>
</ul>
<p>These services receive your IP address and the request itself, like any website you visit.</p>
<h2>Sync via Google Drive (optional)</h2>
<p>If you choose <i>Connect with Google</i>, you sign in with Google and allow the app the permission <code>drive.appdata</code>. With it the app can only read and write its own files (one per profile) in a hidden app folder of <b>your own</b> Google Drive. It cannot see, read or change any other file in your Drive, and it does not receive your name, e-mail address or contacts.</p>
<ul>
<li><b>What is stored there:</b> one file per profile with your learning progress, games, analyses, repertoires, opponents and preparations, your usernames on Lichess and Chess.com, training plan, labels and trainer settings, so that your other devices can merge it.</li>
<li><b>Visible folder (optional):</b> if you choose <i>Create a visible folder in Drive</i>, you also allow the permission <code>drive.file</code>. The app then puts copies of your repertoires (PGN) and of the full backup into a folder “Horsey Analytics” in your own Drive. With this permission it only sees files it created itself. You can delete the folder in Drive at any time.</li>
<li><b>How it is used:</b> only to sync your own data between your own devices. The synced file is transferred directly between your browser and Google. It is never sent to us or to anyone else, never used for advertising, and never read by humans.</li>
<li><b>Sign-in and tokens:</b> Google gives the app an access token that is valid for one hour and, for a lasting sign-in, a refresh token. Both are kept only in your browser. To obtain and renew the access token, your browser sends the sign-in code or the refresh token to a function of this app at Cloudflare (<code>/api/google-token</code>), which passes it on to Google and returns the answer. The function stores and logs none of this, and your synced data never passes through it.</li>
<li><b>Stop and delete:</b> <i>Settings › Web app › Automatically via Google Drive › Disconnect</i> can also delete these files; the visible folder you delete in Drive yourself. You can remove the app's access at any time at <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>.</li>
</ul>
<p>Horsey Analytics' use and transfer of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
<h2>Feedback form (optional)</h2>
<p>If you send a message under <i>Feedback &amp; bug reports</i> or in the message in which Leon asks for feedback, we receive your text, the app version, your browser type, window size and language, and, only if you add them, your e-mail address and the app's log. The log can contain file names and usernames. Before you send, the form shows the technical details and the log. Without an e-mail address, and if you name nobody in the text or log, the message does not tell us who you are.</p>
<ul>
<li><b>How it reaches us:</b> through a function of this app at Cloudflare (<code>/api/feedback</code>) and the e-mail service Resend (Resend, Inc., USA, certified under the EU-US Data Privacy Framework) to our Gmail mailbox (Google). See the privacy policies of <a href="https://resend.com/legal/privacy-policy">Resend</a> and <a href="https://policies.google.com/privacy">Google</a>.</li>
<li><b>IP address:</b> the function does not store it or pass it on. It keeps it in memory for a short time only, to stop mass mailings.</li>
<li><b>Purpose and storage:</b> only to improve the app and to answer you (legitimate interest, Art. 6(1)(f) GDPR). Resend keeps sent messages for 30 days. We delete them from our mailbox when we no longer need them, or earlier if you ask.</li>
</ul>
<h2>Your rights</h2>
<p>Under the GDPR you have the right to access, rectification, erasure, restriction of processing, data portability and objection, and the right to lodge a complaint with a data protection supervisory authority. Apart from feedback you send us, we store no personal data ourselves, so you can exercise most of these rights directly in the app or in your browser. For questions, contact us at the address above.</p>
"""
privacy_de = f"""<h1>Datenschutzerklärung</h1>
<p><b>Kurz:</b> Horsey Analytics läuft in deinem Browser und braucht kein Konto. Deine Daten bleiben auf deinem Gerät, außer du schaltest den Abgleich mit deinem eigenen Google Drive ein, exportierst Repertoires zu Lichess oder schickst uns Feedback. Cloudflare liefert die App aus und zählt Seitenaufrufe ohne Cookies. Eine kleine Funktion bei Cloudflare hilft bei der Google-Anmeldung und speichert nichts. Was du ins Feedback-Formular schreibst, bekommen wir per E-Mail.</p>
<h2>Verantwortlich</h2>
<p>{KONTAKT_DE}</p>
<h2>Daten auf deinem Gerät</h2>
<p>Repertoires, Lernstände, Partien, Analysen und Einstellungen liegen in deinem Browser (IndexedDB, Dateispeicher des Browsers, localStorage) oder in einem Ordner auf deinem Rechner, den du wählst. Wir können diese Daten weder sehen noch abrufen. Du kannst alles jederzeit unter <i>Optionen › Web-App › Alle meine Daten löschen</i> oder über die Website-Daten deines Browsers löschen.</p>
<h2>Hosting</h2>
<p>Die Dateien der App liefert Cloudflare Pages (Cloudflare, Inc.) aus. Beim Laden verarbeitet Cloudflare technische Daten wie deine IP-Adresse und den Zeitpunkt des Abrufs, um die Dateien auszuliefern und den Dienst zu schützen (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Siehe <a href="https://www.cloudflare.com/de-de/privacypolicy/">Datenschutzerklärung von Cloudflare</a>. Die App setzt keine eigenen Cookies.</p>
<h2>Statistik der Seitenaufrufe</h2>
<p>Mit Cloudflare Web Analytics sehen wir, wie oft die App geöffnet wird (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Ein kleines Skript von Cloudflare (static.cloudflareinsights.com) meldet die geöffnete Seite, die verweisende Seite, Ladezeiten und technische Angaben wie Browsertyp und Land. Nach Angaben von <a href="https://www.cloudflare.com/web-analytics/">Cloudflare</a> verwendet es weder Cookies noch lokalen Speicher und erkennt einzelne Besucher nicht über IP-Adresse oder Browser wieder. Wir sehen nur Summen. Deine Repertoires, Partien und Lernstände sind nicht dabei. Du kannst das Skript mit einem Inhaltsblocker sperren; die App funktioniert auch ohne.</p>
<h2>Dienste, die die App abfragt</h2>
<p>Nur wenn du eine Funktion benutzt, die sie braucht, verbindet sich dein Browser direkt mit:</p>
<ul>
<li><b>Lichess</b> (lichess.org): deine öffentlichen Partien und die von Gegnern, die du nachschlägst, Eröffnungsdatenbank, fertige Bewertungen von Stellungen, Endspieldatenbank und die freiwillige Lichess-Anmeldung. Exportierst du Repertoires als <b>Lichess-Studie</b>, lädt die App deren Züge und Kommentare in dein Lichess-Konto hoch. <a href="https://lichess.org/privacy">Datenschutz</a>.</li>
<li><b>Chess.com</b>: deine öffentlichen Partien und die von Gegnern, die du nachschlägst. <a href="https://www.chess.com/legal/privacy">Datenschutz</a>.</li>
<li><b>Wikibooks</b> (Wikimedia): Erklärungen zu Eröffnungen. <a href="https://foundation.wikimedia.org/wiki/Policy:Privacy_policy">Datenschutz</a>.</li>
<li><b>GitHub</b> (raw.githubusercontent.com): Liste der Eröffnungsnamen. <a href="https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement">Datenschutz</a>.</li>
<li><b>Hugging Face</b>: einmaliger Download des Maia-Modells, wenn du Maia einschaltest. <a href="https://huggingface.co/privacy">Datenschutz</a>.</li>
<li><b>Google</b>: nur, wenn du den Abgleich zwischen PC und Handy einschaltest (nächster Abschnitt).</li>
</ul>
<p>Diese Dienste erhalten wie jede Website deine IP-Adresse und die Anfrage selbst.</p>
<h2>Abgleich über Google Drive (freiwillig)</h2>
<p>Wählst du <i>Mit Google verbinden</i>, meldest du dich bei Google an und erlaubst der App die Berechtigung <code>drive.appdata</code>. Damit kann die App nur ihre eigenen Dateien (eine je Profil) in einem versteckten App-Ordner <b>deines eigenen</b> Google Drive lesen und schreiben. Andere Dateien in deinem Drive kann sie weder sehen noch lesen oder ändern, und sie erhält weder deinen Namen noch deine E-Mail-Adresse oder Kontakte.</p>
<ul>
<li><b>Was dort liegt:</b> je Profil eine Datei mit deinen Lernständen, Partien, Analysen, Repertoires, Gegnern und Vorbereitungen, deinen Benutzernamen bei Lichess und Chess.com, Trainingsplan, Labels und Trainer-Einstellungen, damit deine anderen Geräte sie zusammenführen können.</li>
<li><b>Sichtbarer Ordner (freiwillig):</b> Wählst du <i>Sichtbaren Ordner in Drive anlegen</i>, erlaubst du zusätzlich die Berechtigung <code>drive.file</code>. Die App legt dann Kopien deiner Repertoires (PGN) und der Komplett-Sicherung in einen Ordner „Horsey Analytics“ in deinem eigenen Drive. Sie sieht damit nur Dateien, die sie selbst angelegt hat. Den Ordner kannst du in Drive jederzeit löschen.</li>
<li><b>Wofür:</b> nur zum Abgleich deiner eigenen Daten zwischen deinen eigenen Geräten (Art. 6 Abs. 1 lit. a DSGVO, deine Einwilligung). Die Abgleichdatei geht direkt zwischen deinem Browser und Google hin und her, nie an uns oder Dritte, nie für Werbung, und kein Mensch liest sie.</li>
<li><b>Anmeldung und Tokens:</b> Google gibt der App ein Zugangs-Token, das eine Stunde gilt, und für die dauerhafte Anmeldung ein Refresh-Token. Beide liegen nur in deinem Browser. Um das Zugangs-Token zu holen und zu erneuern, schickt dein Browser den Anmeldecode oder das Refresh-Token an eine Funktion dieser App bei Cloudflare (<code>/api/google-token</code>). Sie reicht es an Google weiter und gibt die Antwort zurück. Die Funktion speichert und protokolliert davon nichts, und deine abgeglichenen Daten laufen nie über sie.</li>
<li><b>Beenden und löschen:</b> <i>Optionen › Web-App › Automatisch über Google Drive › Trennen</i> kann diese Dateien auch löschen; den sichtbaren Ordner löschst du selbst in Drive. Den Zugriff der App kannst du jederzeit unter <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a> entziehen.</li>
</ul>
<p>Die Nutzung und Weitergabe von Informationen, die Horsey Analytics über Google-APIs erhält, entspricht der <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a> einschließlich der Anforderungen zur eingeschränkten Nutzung (Limited Use).</p>
<h2>Feedback-Formular (freiwillig)</h2>
<p>Schickst du unter <i>Feedback &amp; Fehler melden</i> oder in der Nachricht, in der Leon um Feedback bittet, etwas ab, erhalten wir deinen Text, den Stand der App, Browsertyp, Fenstergröße und Sprache und, nur wenn du sie angibst, deine E-Mail-Adresse und das Protokoll der App. Im Protokoll können Dateinamen und Benutzernamen stehen. Die technischen Angaben und das Protokoll zeigt das Formular vor dem Absenden an. Ohne E-Mail-Adresse, und wenn in Text und Protokoll kein Name steht, erfahren wir aus der Nachricht nicht, wer du bist.</p>
<ul>
<li><b>Weg:</b> über eine Funktion dieser App bei Cloudflare (<code>/api/feedback</code>) und den E-Mail-Dienst Resend (Resend, Inc., USA, zertifiziert nach dem EU-US Data Privacy Framework) in unser Gmail-Postfach (Google). Siehe die Datenschutzerklärungen von <a href="https://resend.com/legal/privacy-policy">Resend</a> und <a href="https://policies.google.com/privacy?hl=de">Google</a>.</li>
<li><b>IP-Adresse:</b> Die Funktion speichert sie nicht und gibt sie nicht weiter. Sie hält sie nur kurz im Arbeitsspeicher, um Massensendungen zu bremsen.</li>
<li><b>Zweck und Dauer:</b> nur, um die App zu verbessern und dir zu antworten (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Resend bewahrt gesendete Nachrichten 30 Tage auf. Aus unserem Postfach löschen wir sie, wenn wir sie nicht mehr brauchen, oder früher, wenn du darum bittest.</li>
</ul>
<h2>Deine Rechte</h2>
<p>Nach der DSGVO hast du das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch sowie das Recht, dich bei einer Datenschutz-Aufsichtsbehörde zu beschweren. Eine Einwilligung kannst du jederzeit widerrufen (Trennen, siehe oben). Außer Feedback, das du uns schickst, speichern wir selbst keine personenbezogenen Daten. Deshalb kannst du die meisten Rechte direkt in der App oder im Browser ausüben. Bei Fragen erreichst du uns unter der Adresse oben.</p>
"""
terms_en = f"""<h1>Terms of use</h1>
<ol>
<li><b>The app.</b> Horsey Analytics is a free tool for building, checking and training chess opening repertoires. It is free software under the <a href="https://www.gnu.org/licenses/agpl-3.0.html">GNU Affero General Public License, version 3 or later</a>. These terms apply to using the version at horsey-analytics.pages.dev; the licence governs copying and changing the program. The <a href="https://github.com/GerdDevPferd/horsey-analytics-source">source code</a> is public. The name “Horsey Analytics” and the logo are <a href="https://github.com/GerdDevPferd/horsey-analytics-source/blob/main/NAME-AND-LOGO.md">not covered by the licence</a>: changed versions need their own.</li>
<li><b>Beta.</b> The app is in a beta phase. Features may change or be removed, and errors may occur.</li>
<li><b>No warranty.</b> The app is provided free of charge and “as is”, without any warranty. We are liable only for intent and gross negligence, and for injury to life, body or health; mandatory statutory liability remains unaffected.</li>
<li><b>Your data.</b> Your data is stored on your device and, if you choose, in your own Google Drive. You are responsible for backups (for example <i>Settings › Full backup</i>). We cannot restore lost data.</li>
<li><b>Other services.</b> When you use Lichess, Chess.com, Google or other services through the app, their own terms apply. Use the app in line with them, for example the <a href="https://lichess.org/terms-of-service">Lichess terms of service</a>.</li>
<li><b>Fair use.</b> Do not use the app to overload or misuse the services it connects to.</li>
<li><b>Changes.</b> We may update these terms; the current version is always on this page.</li>
<li><b>Contact.</b> {KONTAKT_EN}</li>
</ol>
"""
terms_de = f"""<h1>Nutzungsbedingungen</h1>
<ol>
<li><b>Die App.</b> Horsey Analytics ist ein kostenloses Werkzeug, um Schach-Eröffnungsrepertoires aufzubauen, zu prüfen und zu trainieren. Es ist freie Software unter der <a href="https://www.gnu.org/licenses/agpl-3.0.html">GNU Affero General Public License, Version 3 oder später</a>. Diese Bedingungen gelten für die Nutzung unter horsey-analytics.pages.dev; für das Kopieren und Ändern des Programms gilt die Lizenz. Der <a href="https://github.com/GerdDevPferd/horsey-analytics-source">Quelltext</a> ist öffentlich. Der Name „Horsey Analytics“ und das Logo <a href="https://github.com/GerdDevPferd/horsey-analytics-source/blob/main/NAME-AND-LOGO.md">fallen nicht unter die Lizenz</a>: Veränderte Fassungen brauchen eigene.</li>
<li><b>Beta.</b> Die App ist in einer Beta-Phase. Funktionen können sich ändern oder wegfallen, Fehler sind möglich.</li>
<li><b>Keine Gewähr.</b> Die App wird unentgeltlich und ohne Gewähr bereitgestellt. Wir haften nur für Vorsatz und grobe Fahrlässigkeit sowie bei Verletzung von Leben, Körper oder Gesundheit; zwingende gesetzliche Haftung bleibt unberührt.</li>
<li><b>Deine Daten.</b> Deine Daten liegen auf deinem Gerät und, wenn du willst, in deinem eigenen Google Drive. Für Sicherungen bist du selbst verantwortlich (z. B. <i>Optionen › Komplett-Sicherung</i>). Verlorene Daten können wir nicht wiederherstellen.</li>
<li><b>Andere Dienste.</b> Nutzt du über die App Lichess, Chess.com, Google oder andere Dienste, gelten deren Bedingungen. Nutze die App im Einklang damit, z. B. mit den <a href="https://lichess.org/terms-of-service">Nutzungsbedingungen von Lichess</a>.</li>
<li><b>Faire Nutzung.</b> Nutze die App nicht, um die angebundenen Dienste zu überlasten oder zu missbrauchen.</li>
<li><b>Änderungen.</b> Wir können diese Bedingungen anpassen; die aktuelle Fassung steht immer auf dieser Seite.</li>
<li><b>Kontakt.</b> {KONTAKT_DE}</li>
</ol>
"""
out = sys.argv[1]; kontakt = sys.argv[2] if len(sys.argv) > 2 else ""
for fn, title, en, de in [("privacy.html","Privacy policy",privacy_en,privacy_de),("terms.html","Terms of use",terms_en,terms_de)]:
    html = page(title,en,de,fn)
    if not kontakt:
        html = html.replace(', e-mail: <a href="mailto:KONTAKT">KONTAKT</a>', '').replace(', E-Mail: <a href="mailto:KONTAKT">KONTAKT</a>', '')
    open(f"{out}/{fn}","w").write(html.replace("KONTAKT",kontakt))
