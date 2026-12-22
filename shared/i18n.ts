export type Locale = "nl" | "en";

export function detectLanguage(languages: readonly string[]): Locale {
  for (const language of languages) {
    const base = language.trim().toLowerCase().split(/[-_]/)[0];
    if (base === "nl" || base === "en") return base;
  }
  return "nl";
}

export function resolveLanguage(saved: string | null, languages: readonly string[]): Locale {
  return saved === "nl" || saved === "en" ? saved : detectLanguage(languages);
}

export const dutch = {
  "Helping hands": "Handjes",
  "Copy helping hands link": "Kopieer handjeslink",
  "Anyone with this link can see and change volunteer sign-ups.":
    "Iedereen met deze link kan aanmeldingen bekijken en aanpassen.",
  "A volunteer can only sign up once for each role.":
    "Een vrijwilliger kan zich maar één keer per rol aanmelden.",
  "Helping hands can only be added to run sheet items.":
    "Handjes kunnen alleen aan draaiboekonderdelen worden toegevoegd.",
  "Helping hands roles must have unique identifiers.":
    "Handjesrollen moeten unieke identificaties hebben.",
  "A helping hands role no longer exists. Refresh and try again.":
    "Een handjesrol bestaat niet meer. Vernieuw de pagina en probeer het opnieuw.",
  "Helping hands page not found or the sharing key is invalid.":
    "De handjespagina is niet gevonden of de deelsleutel is ongeldig.",
  "{signed} of {needed}": "{signed} van {needed}",
  Role: "Rol",
  "People needed": "Aantal nodig",
  "Volunteers (one name per line)": "Vrijwilligers (één naam per regel)",
  "Remove role": "Rol verwijderen",
  "Add role": "Rol toevoegen",
  "Your name": "Je naam",
  "Enter your name or choose an existing name to change its sign-ups.":
    "Vul je naam in of kies een bestaande naam om aanmeldingen te wijzigen.",
  "Choose roles": "Kies rollen",
  "Signing up as {name}": "Aanmelden als {name}",
  "Save choices": "Keuzes opslaan",
  "Change name": "Naam wijzigen",
  "Your choices have been saved.": "Je keuzes zijn opgeslagen.",
  "Your change could not be confirmed. Choices have been reloaded; please check them.":
    "Je wijziging kon niet worden bevestigd. Je keuzes zijn opnieuw geladen; controleer ze.",
  "Could not refresh choices. Try again before making changes.":
    "Je keuzes konden niet worden vernieuwd. Probeer het opnieuw voordat je wijzigingen maakt.",
  "Choices have been reloaded. Please check them.":
    "Je keuzes zijn opnieuw geladen. Controleer ze.",
  "The run sheet changed. Choose your name again to reload your choices.":
    "Het draaiboek is gewijzigd. Kies je naam opnieuw om je keuzes opnieuw te laden.",
  "This helping hands link is incomplete or invalid.":
    "Deze handjeslink is onvolledig of ongeldig.",
  "Loading helping hands…": "Handjes laden…",
  "No helping hands roles yet.": "Er zijn nog geen handjesrollen.",
  "Updated helping hands sign-ups": "Handjesaanmeldingen bijgewerkt",
  "Run sheet": "Draaiboek",
  Now: "Nu",
  "Current time: {time}": "Huidige tijd: {time}",
  "Run sheet item": "Draaiboekonderdeel",
  "Plan the day and share a read-only timeline.":
    "Plan de dag en deel een tijdlijn om te bekijken.",
  "Plan the day with a flexible timeline.": "Plan de dag met een flexibele tijdlijn.",
  "My run sheet": "Mijn draaiboek",
  "Run sheet item identifiers must be unique.":
    "Draaiboekonderdelen moeten unieke identificaties hebben.",
  "Replaced run sheet": "Draaiboek vervangen",
  "The saved run sheet draft is unreadable.": "Het opgeslagen draaiboek is onleesbaar.",
  "Could not read the saved run sheet.": "Het opgeslagen draaiboek kon niet worden gelezen.",
  "Could not save the run sheet.": "Het draaiboek kon niet worden opgeslagen.",
  "Could not load the run sheet.": "Het draaiboek kon niet worden geladen.",
  "Your run sheet draft is saved on this device as you edit.":
    "Je draaiboek wordt tijdens het bewerken op dit apparaat opgeslagen.",
  "Anonymous drafts are saved online for this browser. Clearing browser storage or losing this device makes them inaccessible; sign in to use drafts across devices.":
    "Anonieme ontwerpen worden online voor deze browser opgeslagen. Als je browsergegevens wist of dit apparaat kwijtraakt, kun je er niet meer bij. Log in om ontwerpen op meerdere apparaten te gebruiken.",
  "Your run sheet draft is saved to your account online.":
    "Je draaiboek wordt online in je account opgeslagen.",
  "Your stage plan draft is saved to your account online.":
    "Je podiumplan wordt online in je account opgeslagen.",
  "Your previous local run sheet is still on this device and could not be uploaded.":
    "Je eerdere lokale draaiboek staat nog op dit apparaat, maar kon niet worden geüpload.",
  "Your previous local stage plan is still on this device and could not be uploaded.":
    "Je eerdere lokale podiumplan staat nog op dit apparaat, maar kon niet worden geüpload.",
  "Refresh saved draft": "Opgeslagen ontwerp vernieuwen",
  "Confirm refresh": "Vernieuwen bevestigen",
  "Refreshing replaces the open editor and any unsaved form.":
    "Vernieuwen vervangt de editor en eventuele niet-opgeslagen wijzigingen.",
  "Could not migrate your saved run sheet.": "Je opgeslagen draaiboek kon niet worden overgezet.",
  "Could not load your saved run sheet.": "Je opgeslagen draaiboek kon niet worden geladen.",
  "Could not save your run sheet online.": "Je draaiboek kon niet online worden opgeslagen.",
  "Could not migrate your saved stage plan.": "Je opgeslagen podiumplan kon niet worden overgezet.",
  "Could not load your saved stage plan.": "Je opgeslagen podiumplan kon niet worden geladen.",
  "Retry upload": "Upload opnieuw proberen",
  "Loading your run sheet…": "Je draaiboek laden…",
  "Loading your stage plan…": "Je podiumplan laden…",
  "Concert run sheets": "Concertdraaiboeken",
  "Load a concert run sheet or save this draft to a concert.":
    "Laad een concertdraaiboek of sla dit ontwerp op bij een concert.",
  "Open a group on this device to use its concert run sheets.":
    "Open een groep op dit apparaat om de concertdraaiboeken te gebruiken.",
  "Loading replaces this device's draft, including any unsaved form.":
    "Laden vervangt het ontwerp op dit apparaat, inclusief een eventueel niet-opgeslagen formulier.",
  "Saving replaces the concert's run sheet with this saved draft.":
    "Opslaan vervangt het concertdraaiboek door dit opgeslagen ontwerp.",
  "Piece links not present in the destination concert will be removed.":
    "Verwijzingen naar stukken die niet in het doelconcert staan worden verwijderd.",
  "Confirm load": "Laden bevestigen",
  "Confirm replacement": "Vervangen bevestigen",
  "Load run sheet": "Draaiboek laden",
  "Save run sheet to concert": "Draaiboek opslaan bij concert",
  "Run sheet loaded from {concert}.": "Draaiboek geladen uit {concert}.",
  "Run sheet saved to {concert}.": "Draaiboek opgeslagen bij {concert}.",
  "{count} piece links were removed because they do not exist in this concert.":
    "{count} verwijzingen naar stukken zijn verwijderd omdat ze niet in dit concert staan.",
  "A run sheet can contain at most 80 items when saving to a concert.":
    "Een draaiboek kan maximaal 80 onderdelen bevatten bij het opslaan bij een concert.",
  Share: "Delen",
  "Copy edit link": "Kopieer bewerklink",
  "Copy view-only link": "Kopieer kijklink",
  "Full access: anyone with this link can view and edit everything in this group.":
    "Volledige toegang: iedereen met deze link kan alles in deze groep bekijken en bewerken.",
  "Full access: anyone with this link can view and edit this concert.":
    "Volledige toegang: iedereen met deze link kan dit concert bekijken en bewerken.",
  "Could not create the view-only link.": "De kijklink kon niet worden gemaakt.",
  "Anyone with this link can see the run sheet, setlist, floorplans and player assignments.":
    "Iedereen met deze link kan het draaiboek, de setlist, plattegronden en spelersindelingen bekijken.",
  "Anyone with this link can view this group and its concerts, but cannot edit them.":
    "Iedereen met deze link kan deze groep en de concerten bekijken, maar niet bewerken.",
  "Open the complete group sharing link to continue.":
    "Open de volledige groepslink om verder te gaan.",
  "Could not load this group.": "Deze groep kon niet worden geladen.",
  "Could not save your group.": "Je groep kon niet worden opgeslagen.",
  "No concerts yet.": "Er zijn nog geen concerten.",
  "Concert overview": "Concertoverzicht",
  "Concert planning": "Concertplanning",
  "Loading floorplans…": "Plattegronden laden…",
  "No pieces yet.": "Er staan nog geen stukken in de setlist.",
  "Edit run sheet": "Draaiboek bewerken",
  "Add item": "Onderdeel toevoegen",
  "Add section": "Sectie toevoegen",
  "No run sheet items yet.": "Er staan nog geen onderdelen in het draaiboek.",
  Section: "Sectie",
  Ungrouped: "Zonder sectie",
  "No section date set": "Geen sectiedatum ingesteld",
  "Choose a section date.": "Kies een datum voor de sectie.",
  "The selected section no longer exists. Cancel and try again.":
    "De geselecteerde sectie bestaat niet meer. Annuleer en probeer opnieuw.",
  "Delete this section and its items, or move its items elsewhere?":
    "Deze sectie met onderdelen verwijderen, of de onderdelen verplaatsen?",
  "Move items to": "Onderdelen verplaatsen naar",
  "Delete section and items": "Sectie en onderdelen verwijderen",
  "Move items and delete section": "Onderdelen verplaatsen en sectie verwijderen",
  "Section details": "Sectiegegevens",
  "Item details": "Onderdeelgegevens",
  Time: "Tijd",
  Location: "Locatie",
  Responsible: "Verantwoordelijke",
  Link: "Link",
  "Setlist piece": "Stuk uit de setlist",
  "Open link": "Link openen",
  "{minutes} min": "{minutes} min",
  "Read-only view": "Alleen bekijken",
  Print: "Afdrukken",
  "This run sheet link is incomplete or invalid.": "Deze draaiboeklink is onvolledig of ongeldig.",
  "Loading run sheet…": "Draaiboek laden…",
  "Run sheet not found or the sharing key is invalid.":
    "Draaiboek niet gevonden of de deelsleutel is ongeldig.",
  "Reordered run sheet": "Draaiboekvolgorde gewijzigd",
  "Reordering must include every run sheet item exactly once.":
    "Bij het wijzigen van de volgorde moet elk draaiboekonderdeel precies één keer voorkomen.",
  "Your language choice could not be saved on this device.":
    "Je taalkeuze kon niet op dit apparaat worden opgeslagen.",
  "Sign in or create an account": "Inloggen of een account aanmaken",
  "Your PodiumPanda account": "Je PodiumPanda-account",
  "Saved concert shortcuts": "Opgeslagen concertsnelkoppelingen",
  "Loading your saved shortcuts…": "Je opgeslagen snelkoppelingen laden…",
  "Could not save your group shortcut to your account.":
    "De groepssnelkoppeling kon niet in je account worden opgeslagen.",
  "Could not save your concert shortcut to your account.":
    "De concertsnelkoppeling kon niet in je account worden opgeslagen.",
  "Could not load your saved account shortcuts.":
    "Je opgeslagen account-snelkoppelingen konden niet worden geladen.",
  "Accounts are optional. You can keep using PodiumPanda and shared links without signing in.":
    "Een account is optioneel. Je kunt PodiumPanda en gedeelde links blijven gebruiken zonder in te loggen.",
  "You’re signed in. Your shared links still work as before.":
    "Je bent ingelogd. Gedeelde links blijven werken zoals voorheen.",
  "Import data from this browser?": "Gegevens uit deze browser importeren?",
  "Add missing data from this browser? Existing account data is kept.":
    "Ontbrekende gegevens uit deze browser toevoegen? Bestaande accountgegevens blijven behouden.",
  "Some items could not be imported. You can retry without losing the source data.":
    "Sommige onderdelen konden niet worden geïmporteerd. Je kunt het opnieuw proberen; de brongegevens blijven behouden.",
  "Your data could not be imported. Please try again.":
    "Je gegevens konden niet worden geïmporteerd. Probeer het opnieuw.",
  "Importing…": "Importeren…",
  Import: "Importeren",
  "Not now": "Niet nu",
  "Account deletion in progress": "Je account wordt verwijderd",
  "Deletion is queued.": "De verwijdering staat in de wachtrij.",
  "Removing your personal data…": "Je persoonlijke gegevens verwijderen…",
  "Removing your saved drafts…": "Je opgeslagen ontwerpen verwijderen…",
  "Revoking your sessions…": "Je sessies intrekken…",
  "Removing your account identity…": "Je account verwijderen…",
  "Account deletion is complete.": "Je account is verwijderd.",
  "Account deletion needs attention.": "De accountverwijdering vereist aandacht.",
  "Account deletion was cancelled.": "De accountverwijdering is geannuleerd.",
  "Checking account deletion progress…": "Voortgang van accountverwijdering controleren…",
  "Could not read the account deletion status.":
    "De status van de accountverwijdering kon niet worden gelezen.",
  "Could not save the account deletion status on this device.":
    "De status van de accountverwijdering kon niet op dit apparaat worden opgeslagen.",
  "Could not start account deletion. Please try again.":
    "De accountverwijdering kon niet worden gestart. Probeer het opnieuw.",
  "Could not retry account deletion. Please try again.":
    "De accountverwijdering kon niet opnieuw worden gestart. Probeer het opnieuw.",
  "Your account and personal data have been removed.":
    "Je account en persoonlijke gegevens zijn verwijderd.",
  "Retry cleanup": "Opruimen opnieuw proberen",
  "Deleting your account removes your personal data and drafts. Shared groups and concerts remain available through their existing links. This cannot be undone.":
    "Bij het verwijderen van je account worden je persoonlijke gegevens en ontwerpen verwijderd. Gedeelde groepen en concerten blijven via hun bestaande links beschikbaar. Dit kan niet ongedaan worden gemaakt.",
  "Delete my account": "Mijn account verwijderen",
  "Delete account": "Account verwijderen",
  "The draft save could not be confirmed. Reload the current draft before trying again.":
    "Het opslaan van het ontwerp kon niet worden bevestigd. Laad het huidige ontwerp opnieuw voordat je het opnieuw probeert.",
  "The draft is too large to save.": "Het ontwerp is te groot om op te slaan.",
  "The draft upload failed.": "Het uploaden van het ontwerp is mislukt.",
  "The uploaded draft did not match the selected tool.":
    "Het geüploade ontwerp komt niet overeen met de geselecteerde tool.",
  "The saved draft does not match the selected tool.":
    "Het opgeslagen ontwerp komt niet overeen met de geselecteerde tool.",
  "The draft upload URL is invalid.": "De uploadlink voor het ontwerp is ongeldig.",
  "Online drafts are only available in a browser.":
    "Online ontwerpen zijn alleen beschikbaar in een browser.",
  "The anonymous draft owner is unreadable. Keep using this browser until its data can be recovered.":
    "De eigenaar van het anonieme ontwerp kan niet worden gelezen. Blijf deze browser gebruiken totdat de gegevens kunnen worden hersteld.",
  "Sign in to access account drafts.": "Log in om accountontwerpen te openen.",
  "The online draft request failed.": "Het online verzoek voor het ontwerp is mislukt.",
  "The saved draft changed in another session.":
    "Het opgeslagen ontwerp is in een andere sessie gewijzigd.",
  "The current draft differs from this edit.": "Het huidige ontwerp verschilt van deze wijziging.",
  "Create account": "Account aanmaken",
  "Create your account": "Maak je account aan",
  "Verify your email": "Verifieer je e-mailadres",
  "Reset your password": "Wachtwoord opnieuw instellen",
  "Choose a new password": "Kies een nieuw wachtwoord",
  Email: "E-mailadres",
  Password: "Wachtwoord",
  "New password": "Nieuw wachtwoord",
  "Email verification code": "Verificatiecode",
  "Forgot password?": "Wachtwoord vergeten?",
  "Already have a verification code?": "Heb je al een verificatiecode?",
  "Already have a reset code?": "Heb je al een resetcode?",
  "Main menu": "Hoofdmenu",
  "Resend verification code": "Verificatiecode opnieuw sturen",
  "Back to sign in": "Terug naar inloggen",
  "Check your email for a verification code.": "Controleer je e-mail voor de verificatiecode.",
  "Your email is verified. You can now sign in.":
    "Je e-mailadres is geverifieerd. Je kunt nu inloggen.",
  "If an account exists, a reset code is on its way.":
    "Als er een account bestaat, is er een resetcode onderweg.",
  "Your password has been updated. Sign in with your new password.":
    "Je wachtwoord is bijgewerkt. Log in met je nieuwe wachtwoord.",
  "A new verification code has been sent.": "Er is een nieuwe verificatiecode verstuurd.",
  "The verification code is incorrect.": "De verificatiecode is onjuist.",
  "The verification code has expired. Request a new code.":
    "De verificatiecode is verlopen. Vraag een nieuwe code aan.",
  "The email or reset code is incorrect or has expired.":
    "Het e-mailadres of de resetcode is onjuist of verlopen.",
  "Too many attempts. Please try again later.": "Te veel pogingen. Probeer het later opnieuw.",
  "An account with this email already exists.": "Er bestaat al een account met dit e-mailadres.",
  "The email or password is incorrect.": "Het e-mailadres of wachtwoord is onjuist.",
  "Verify your email address before signing in.": "Verifieer je e-mailadres voordat je inlogt.",
  "The password does not meet the requirements.": "Het wachtwoord voldoet niet aan de vereisten.",
  "The account request failed. Please try again.": "Dit verzoek is mislukt. Probeer het opnieuw.",
  "Could not sign out. Please try again.": "Uitloggen is niet gelukt. Probeer het opnieuw.",
  "Please wait…": "Even geduld…",
  "Verify email": "E-mailadres verifiëren",
  "Send reset code": "Resetcode versturen",
  "Update password": "Wachtwoord bijwerken",
  "Account options": "Accountopties",
  "Sign out": "Uitloggen",
  "Signing out…": "Uitloggen…",
  "Done editing": "Klaar met bewerken",
  "Edit players": "Spelers bewerken",
  "Edit setlist": "Setlist bewerken",
  "Edit preferences": "Voorkeuren bewerken",
  "Edit assignments": "Verdeling bewerken",
  "No players assigned": "Geen spelers toegewezen",
  "No preferences yet": "Nog geen voorkeuren",
  "Edit details": "Gegevens bewerken",
  "Add floorplan": "Podiumplan toevoegen",
  "Edit floorplan": "Podiumplan bewerken",
  "Changes arrived while this form was open. Cancel and reopen it to load the latest details.":
    "Er zijn wijzigingen binnengekomen. Annuleer en open het formulier opnieuw om de nieuwste gegevens te laden.",
  "Settings menu": "Instellingenmenu",
  Settings: "Instellingen",
  Theme: "Thema",
  "Concert sections": "Concertonderdelen",
  "Your group.": "Jouw groep.",
  "Let’s create your group": "Maak je groep aan",
  "Group name": "Groepsnaam",
  "Your orchestra or ensemble": "Je orkest of ensemble",
  "Create group": "Groep aanmaken",
  "Your groups": "Jouw groepen",
  "All groups": "Alle groepen",
  "Groups opened on this device.": "Groepen die je op dit apparaat hebt geopend.",
  "← Back to home": "← Terug naar de startpagina",
  "Create a group, or open a group link you received.":
    "Maak een groep aan of open een ontvangen groepslink.",
  "Open group →": "Groep openen →",
  "Earlier concert shortcuts": "Eerdere concertsnelkoppelingen",
  "These older concerts remain accessible with their original links.":
    "Deze eerdere concerten blijven bereikbaar via hun oorspronkelijke links.",
  "Group workspace": "Groepsomgeving",
  "Group players": "Groepsspelers",
  "Group player": "Groepsspeler",
  "Concert guest": "Gastspeler",
  "Add concert guest": "Gastspeler toevoegen",
  "Group players are managed in the group. Add guests for this concert here.":
    "Groepsspelers beheer je in de groep. Voeg hier gastspelers toe voor dit concert.",
  "Group players cannot be removed after concerts have been created, to preserve concert history.":
    "Groepsspelers kunnen niet worden verwijderd nadat concerten zijn aangemaakt, om de concertgeschiedenis te behouden.",
  Concerts: "Concerten",
  "Create your first concert for this group.": "Maak het eerste concert voor deze groep aan.",
  "Share group": "Groep delen",
  "← Back to group": "← Terug naar de groep",
  "Edit group name": "Groepsnaam wijzigen",
  "Edit group": "Groep bewerken",
  "Remove group shortcut": "Groepssnelkoppeling verwijderen",
  "Removes this shortcut from this browser, not the shared group or its concerts.":
    "Verwijdert alleen de snelkoppeling uit deze browser, niet de gedeelde groep of concerten.",
  "Group icon": "Groepsicoon",
  "Edit group icon": "Groepsicoon wijzigen",
  People: "Mensen",
  Drum: "Trommel",
  Triangle: "Triangel",
  Cymbal: "Bekken",
  Guitar: "Gitaar",
  Piano: "Piano",
  Keyboard: "Keyboard",
  Microphone: "Microfoon",
  Singing: "Zang",
  "Music note": "Muzieknoot",
  "Music note 2": "Muzieknoot 2",
  "Music notes": "Muzieknoten",
  "Music notes 2": "Muzieknoten 2",
  "Music list": "Muzieklijst",
  "Sound bars": "Geluidsbalken",
  "Sound wave": "Geluidsgolf",
  Headphones: "Koptelefoon",
  Speaker: "Luidspreker",
  Radio: "Radio",
  Boombox: "Boombox",
  Record: "Plaat",
  Cassette: "Cassette",
  "Loading your group…": "Je groep laden…",
  "This group link is invalid.": "Deze groepslink is ongeldig.",
  "Group not found or the sharing key is invalid.":
    "Groep niet gevonden of de deelsleutel is ongeldig.",
  "This group changed. Refresh and try your edit again.":
    "Deze groep is gewijzigd. Vernieuw en probeer je wijziging opnieuw.",
  "Group players must be managed in the group.": "Groepsspelers beheer je in de groep.",
  "Browser storage is unavailable. Keep a copy of the group link.":
    "Browseropslag is niet beschikbaar. Bewaar een kopie van de groepslink.",
  "Could not copy automatically. Your sharing link:":
    "Automatisch kopiëren is niet gelukt. Je deellink:",
  "Music link (optional)": "Muzieklink (optioneel)",
  "Music link {number}": "Muzieklink {number}",
  "Remove music link {number}": "Muzieklink {number} verwijderen",
  "Add music link": "Muzieklink toevoegen",
  "Music player": "Muziekspeler",
  "Open music link": "Muzieklink openen",
  "Open on YouTube": "Openen op YouTube",
  "Open on Spotify": "Openen op Spotify",
  "Play in app": "Afspelen in de app",
  "Close player": "Speler sluiten",
  "Floating player": "Zwevende speler",
  "Return player here": "Speler hier terugzetten",
  "This link opens externally. In-app players support YouTube and Spotify.":
    "Deze link opent extern. Afspelen in de app werkt met YouTube en Spotify.",
  "Playback availability is controlled by the provider.":
    "De aanbieder bepaalt wat je kunt afspelen.",
  "Spotify may play previews. Sign in to Spotify for full playback where available.":
    "Spotify speelt mogelijk alleen fragmenten af. Log in bij Spotify om waar mogelijk volledig te luisteren.",
  "Opening or returning the floating player may restart playback.":
    "Het openen of terugzetten van de zwevende speler kan het afspelen opnieuw starten.",
  "Picture-in-Picture is not supported in this browser.":
    "Picture-in-Picture wordt niet ondersteund door deze browser.",
  "Could not open Picture-in-Picture. Try the embedded player or open the link.":
    "Picture-in-Picture openen is niet gelukt. Gebruik de ingesloten speler of open de link.",
  "Pick a date": "Kies een datum",
  "Clear date": "Datum wissen",
  "Opening PodiumPanda…": "PodiumPanda openen…",
  "Make room for music": "Maak ruimte voor muziek",
  "App switcher": "Appkiezer",
  Apps: "Apps",
  Metronome: "Metronoom",
  Upcoming: "Aankomend",
  "Past events": "Afgelopen evenementen",
  Tuner: "Stemapparaat",
  "Decibel meter": "Decibelmeter",
  "Tone generator": "Toongenerator",
  Transposition: "Transponeren",
  "Stage planner": "Podiumplanner",
  "Wheel of fortune": "Rad van fortuin",
  "Give the wheel a spin and let it decide.": "Draai aan het rad en laat het beslissen.",
  "Spin the wheel": "Draai aan het rad",
  "Spinning…": "Het rad draait…",
  "And the wheel chooses…": "Het rad kiest…",
  "The wheel chose: {entry}": "Het rad koos: {entry}",
  "Wheel entries": "Keuzes op het rad",
  "Enter one option per line. Each line has an equal chance.":
    "Zet elke keuze op een eigen regel. Elke regel heeft evenveel kans.",
  "Add at least one option to spin the wheel.":
    "Voeg minstens één keuze toe om aan het rad te draaien.",
  "Your wheel is saved on this device.": "Je rad wordt op dit apparaat opgeslagen.",
  "Option {number}": "Keuze {number}",
  "Your saved wheel could not be read.": "Je opgeslagen rad kon niet worden gelezen.",
  "Your wheel could not be saved on this device.":
    "Je rad kon niet op dit apparaat worden opgeslagen.",
  "Mute wheel sound": "Radgeluid dempen",
  "Unmute wheel sound": "Radgeluid aanzetten",
  Mute: "Dempen",
  Unmute: "Geluid aan",
  "Could not play the wheel sound.": "Het radgeluid kon niet worden afgespeeld.",
  "Concert floorplans": "Podiumplannen voor concerten",
  "Load from concert": "Laden uit concert",
  "Loading adds a copy to your draft without replacing existing floorplans.":
    "Laden voegt een kopie toe aan je concept zonder bestaande podiumplannen te vervangen.",
  "This concert has no floorplans yet.": "Dit concert heeft nog geen podiumplannen.",
  "Floorplan to load": "Podiumplan om te laden",
  "Load floorplan": "Podiumplan laden",
  "Floorplan loaded from {concert}.": "Podiumplan geladen uit {concert}.",
  "Could not load the floorplan.": "Het podiumplan kon niet worden geladen.",
  "Save to concert": "Opslaan bij concert",
  "Copy the selected draft floorplan and its objects to this concert.":
    "Kopieer het geselecteerde podiumplan en de objecten naar dit concert.",
  "Your standalone floorplans are saved on this device.":
    "Je losse podiumplannen zijn op dit apparaat opgeslagen.",
  "Your standalone floorplans are saved on this device as you edit.":
    "Je losse podiumplannen worden tijdens het bewerken op dit apparaat opgeslagen.",
  "Open a group on this device to save a floorplan to one of its concerts.":
    "Open een groep op dit apparaat om een podiumplan bij een concert op te slaan.",
  Group: "Groep",
  Concert: "Concert",
  "Choose a group": "Kies een groep",
  "Choose a concert": "Kies een concert",
  "This group has no concerts yet.": "Deze groep heeft nog geen concerten.",
  "Save floorplan to concert": "Podiumplan bij concert opslaan",
  "Floorplan saved to {concert}.": "Podiumplan opgeslagen bij {concert}.",
  "Could not save the floorplan. {reason}": "Podiumplan opslaan is niet gelukt. {reason}",
  "The floorplan was partly saved ({count} of {total}). {reason}":
    "Het podiumplan is gedeeltelijk opgeslagen ({count} van {total}). {reason}",
  "Could not load group {group}: {reason}": "Groep {group} laden is niet gelukt: {reason}",
  "The save failed.": "Opslaan is niet gelukt.",
  "The floorplan could not be found.": "Het podiumplan is niet gevonden.",
  "The saved floorplan draft is unreadable.": "Het opgeslagen podiumplan is onleesbaar.",
  "Could not read the saved floorplan draft.": "Het opgeslagen podiumplan kon niet worden gelezen.",
  "Could not read the standalone floorplan draft.": "Het losse podiumplan kon niet worden gelezen.",
  "Could not save the standalone floorplan draft.":
    "Het losse podiumplan kon niet worden opgeslagen.",
  "From instrument": "Van instrument",
  "To instrument": "Naar instrument",
  "Other instrument…": "Ander instrument…",
  "Written pitch relative to concert pitch": "Geschreven toonhoogte ten opzichte van concerttoon",
  "Decrease transposition for {instrument}": "Transpositie verlagen voor {instrument}",
  "Increase transposition for {instrument}": "Transpositie verhogen voor {instrument}",
  semitone: "halve toon",
  semitones: "halve tonen",
  "Choose the written note": "Kies de geschreven noot",
  "Lower octave": "Octaaf lager",
  "Higher octave": "Octaaf hoger",
  "Octave {octave}": "Octaaf {octave}",
  "Swipe to see all notes →": "Veeg om alle noten te zien →",
  "From note": "Van noot",
  "To note": "Naar noot",
  Frequency: "Frequentie",
  "Decrease frequency": "Frequentie verlagen",
  "Increase frequency": "Frequentie verhogen",
  "Previous note": "Vorige noot",
  "Next note": "Volgende noot",
  "Play tone": "Toon afspelen",
  "Stop tone": "Toon stoppen",
  "Starting tone…": "Toon starten…",
  Waveform: "Golfvorm",
  Sine: "Sinus",
  "Triangle wave": "Driehoek",
  "Square wave": "Blokgolf",
  Sawtooth: "Zaagtand",
  Volume: "Volume",
  Balance: "Balans",
  Center: "Midden",
  Left: "Links",
  Right: "Rechts",
  "Could not start tone generator audio.": "De toongenerator kon niet worden gestart.",
  "Could not play tone generator audio.": "De toongenerator kon geen geluid afspelen.",
  "Start at a low volume. Prolonged or loud tones, especially at extreme frequencies, can damage your hearing.":
    "Begin met een laag volume. Langdurige of luide tonen, vooral bij extreme frequenties, kunnen je gehoor beschadigen.",
  "Written note": "Geschreven noot",
  "Pitch perfect!": "Zuiver als een panda!",
  "A little flat": "Een beetje te laag",
  "A little sharp": "Een beetje te hoog",
  "Listening for your note…": "Luisteren naar je noot…",
  "Ready when you are": "Klaar wanneer jij dat bent",
  cents: "cent",
  Flat: "Te laag",
  Sharp: "Te hoog",
  "Your pitch over time": "Je toonhoogte in de tijd",
  "Microphone level": "Microfoonniveau",
  "Listening for sound…": "Luisteren naar geluid…",
  "Microphone level over time": "Microfoonniveau in de tijd",
  "Calibrate to show a sound level.": "Kalibreer om het geluidsniveau te zien.",
  "Estimated sound pressure level": "Geschat geluidsdrukniveau",
  "Microphone overloaded. This level cannot be measured reliably.":
    "Microfoon overstuurd. Dit niveau kan niet betrouwbaar worden gemeten.",
  Calibration: "Kalibratie",
  Calibrate: "Kalibreren",
  Recalibrate: "Opnieuw kalibreren",
  "Reference level (dB SPL)": "Referentieniveau (dB SPL)",
  "Start listening and place a trusted sound level meter next to your microphone. While both hear the same steady sound, enter its unweighted (Z or flat) reading. Recalibrate if you change your microphone or its gain.":
    "Start met luisteren en plaats een betrouwbare geluidsmeter naast je microfoon. Voer de ongewogen waarde (Z of vlak) in terwijl beide hetzelfde constante geluid horen. Kalibreer opnieuw als je van microfoon verandert of de versterking wijzigt.",
  "A steady, unclipped sound is needed to calibrate.":
    "Voor kalibratie is een constant geluid zonder oversturing nodig.",
  "Enter a reference level between 30 and 120 dB SPL.":
    "Voer een referentieniveau tussen 30 en 120 dB SPL in.",
  "Could not read the saved calibration. Please calibrate again.":
    "De opgeslagen kalibratie kon niet worden gelezen. Kalibreer opnieuw.",
  "Calibration could not be saved. It will last until you leave this page.":
    "De kalibratie kon niet worden opgeslagen. Ze blijft geldig totdat je deze pagina verlaat.",
  "The panda needs your microphone to measure sound levels.":
    "De panda heeft je microfoon nodig om het geluidsniveau te meten.",
  "Your instrument": "Je instrument",
  "Concert pitch (C)": "Concertstemming (C)",
  "B♭ trumpet / clarinet": "B♭-trompet / klarinet",
  "E♭ alto saxophone": "E♭-altsaxofoon",
  "B♭ tenor saxophone / bass clarinet": "B♭-tenorsaxofoon / basklarinet",
  "E♭ baritone saxophone": "E♭-baritonsaxofoon",
  "F horn / English horn": "F-hoorn / althobo",
  "E♭ clarinet": "E♭-klarinet",
  "A clarinet": "A-klarinet",
  "Piccolo / soprano recorder": "Piccolo / sopraanblokfluit",
  Glockenspiel: "Klokkenspel",
  "Guitar / double bass": "Gitaar / contrabas",
  "Notes match your written part. Sounding frequency stays the same.":
    "De noten komen overeen met je partij. De klinkende frequentie blijft hetzelfde.",
  "Your tuner settings could not be saved on this device.":
    "Je stemapparaatinstellingen konden niet op dit apparaat worden opgeslagen.",
  "Reference pitch": "Stemtoon",
  "Lower reference pitch": "Stemtoon verlagen",
  "Raise reference pitch": "Stemtoon verhogen",
  "Waiting for microphone…": "Wachten op de microfoon…",
  "Stop listening": "Stop met luisteren",
  "Let the panda listen": "Laat de panda luisteren",
  "The panda needs your microphone to check if you're pitch perfect. Play one sustained note and let those panda ears work!":
    "De panda heeft je microfoon nodig om te horen of je zuiver speelt. Speel één lange noot en laat die pandaoren hun werk doen!",
  "Your audio stays on this device.": "Je geluid blijft op dit apparaat.",
  "Microphone access is unavailable. Use a supported browser on HTTPS or localhost.":
    "Microfoontoegang is niet beschikbaar. Gebruik een ondersteunde browser via HTTPS of localhost.",
  "The microphone stopped. Please start listening again.":
    "De microfoon is gestopt. Laat de panda opnieuw luisteren.",
  "Microphone access was blocked. Allow it in your browser settings, then try again.":
    "Microfoontoegang is geblokkeerd. Geef toestemming in je browserinstellingen en probeer opnieuw.",
  "The panda couldn't hear your microphone. Check your device and try again.":
    "De panda kon je microfoon niet horen. Controleer je apparaat en probeer opnieuw.",
  Tempo: "Tempo",
  "Beats per bar": "Tellen per maat",
  "Decrease beats per bar": "Minder tellen per maat",
  "Increase beats per bar": "Meer tellen per maat",
  "Decrease beat unit": "Kleinere maatnoot",
  "Increase beat unit": "Grotere maatnoot",
  "Decrease subdivision": "Onderverdeling verlagen",
  "Increase subdivision": "Onderverdeling verhogen",
  "Subdivision count {count}": "Onderverdeling {count}",
  "Time signature": "Maatsoort",
  "Time signature value {beats} over {unit}": "Maatsoort {beats} over {unit}",
  Subdivision: "Onderverdeling",
  "Tap tempo": "Tik tempo",
  "Start metronome": "Metronoom starten",
  "Stop metronome": "Metronoom stoppen",
  "Decrease tempo": "Tempo verlagen",
  "Increase tempo": "Tempo verhogen",
  "Audio playback is not supported in this browser.":
    "Audio afspelen wordt niet ondersteund door deze browser.",
  "Could not start metronome audio.": "De metronoom kon niet worden gestart.",
  "Could not play metronome audio.": "De metronoom kon geen geluid afspelen.",
  "Switch to light mode": "Lichte modus inschakelen",
  "Switch to dark mode": "Donkere modus inschakelen",
  Language: "Taal",
  "A little harmony before the concert": "Een beetje harmonie vóór het concert",
  "Your concert.": "Jouw concert.",
  "Everyone in tune.": "Iedereen in harmonie.",
  "Build the setlist, find everyone’s part, and make room on stage. Warm up with the metronome, tuner, tone generator and transposition tools. No accounts needed.":
    "Maak de setlist, verdeel de partijen en richt het podium in. Warm op met de metronoom, stemapparaat, toongenerator en transpositietools. Geen accounts nodig.",
  "Musical apps": "Muzikale apps",
  Setlists: "Setlists",
  "Players & parts": "Spelers & partijen",
  Floorplans: "Podiumplannen",
  "PodiumPanda, a cheerful panda conductor waving a baton":
    "PodiumPanda, een vrolijke pandadirigent met een dirigeerstok",
  "Let’s prepare a concert": "Laten we een concert voorbereiden",
  "Concert name": "Concertnaam",
  "An evening of music": "Een avond vol muziek",
  "Date (optional)": "Datum (optioneel)",
  "Creating…": "Aanmaken…",
  "Create concert": "Concert aanmaken",
  "Everyone with the link can view and edit. Share it only with people you trust.":
    "Iedereen met de link kan alles bekijken en bewerken. Deel de link alleen met mensen die je vertrouwt.",
  "Your recent concerts": "Je recente concerten",
  "Your next concert starts here. Create one above, or open a link from your group.":
    "Je volgende concert begint hier. Maak er hierboven een aan of open een link van je groep.",
  "Open concert →": "Concert openen →",
  "Forget shortcut to {name}": "Snelkoppeling naar {name} vergeten",
  "Who’s playing?": "Wie spelen er mee?",
  "Names, not accounts. Anyone can help keep the roster up to date.":
    "Namen, geen accounts. Iedereen kan helpen de spelerslijst bij te houden.",
  "Player name": "Naam van de speler",
  "Instrument or role": "Instrument of rol",
  "Instrument / role (optional)": "Instrument / rol (optioneel)",
  "Add player": "Speler toevoegen",
  "Add your group to start gathering preferences.":
    "Voeg je groep toe om voorkeuren te verzamelen.",
  "Edit player name": "Naam van de speler bewerken",
  "Edit instrument": "Instrument bewerken",
  Save: "Opslaan",
  Cancel: "Annuleren",
  "No instrument specified": "Geen instrument opgegeven",
  "Edit {name}": "{name} bewerken",
  "Delete {name}": "{name} verwijderen",
  "Delete?": "Verwijderen?",
  "Cancel deletion": "Verwijderen annuleren",
  "The programme": "Het programma",
  "pieces ·": "stukken ·",
  parts: "partijen",
  "Piece title": "Titel van het stuk",
  "Add a piece to the setlist": "Voeg een stuk toe aan de setlist",
  "Add piece": "Stuk toevoegen",
  "Build your setlist, then add whichever parts each piece needs.":
    "Maak je setlist en voeg voor elk stuk de benodigde partijen toe.",
  "Move {name} up": "{name} omhoog verplaatsen",
  "Move {name} down": "{name} omlaag verplaatsen",
  "Move part {name} up": "Partij {name} omhoog verplaatsen",
  "Move part {name} down": "Partij {name} omlaag verplaatsen",
  "Reordering must include every part of the piece exactly once.":
    "Opnieuw ordenen moet elke partij van het stuk precies één keer bevatten.",
  "Reordered parts": "Partijen opnieuw geordend",
  Title: "Titel",
  "Duration (minutes)": "Duur (minuten)",
  Notes: "Notities",
  Floorplan: "Podiumplan",
  "Concert default": "Standaard voor dit concert",
  "Save piece": "Stuk opslaan",
  "New part for {name}": "Nieuwe partij voor {name}",
  "Part name, e.g. Violin 1": "Partijnaam, bijvoorbeeld Viool 1",
  Part: "Partij",
  "Part name": "Partijnaam",
  "Part notes": "Notities bij de partij",
  "Notes (optional)": "Notities (optioneel)",
  "Edit part {name}": "Partij {name} bewerken",
  "What would everyone like to play?": "Wat wil iedereen graag spelen?",
  "Give everyone their part": "Verdeel de partijen",
  "Preferences are suggestions, not final assignments.":
    "Voorkeuren zijn suggesties, geen definitieve toewijzingen.",
  "Assign several players to a part, and several parts to a player. Preferences don’t restrict your decisions.":
    "Wijs meerdere spelers aan een partij toe en meerdere partijen aan een speler. Voorkeuren beperken je keuzes niet.",
  "Only show me": "Alleen mij tonen",
  "No parts assigned to you yet.": "Er zijn nog geen partijen aan jou toegewezen.",
  "Turn off Only show me to assign more parts.":
    "Schakel Alleen mij tonen uit om meer partijen toe te wijzen.",
  "Editing preferences for": "Voorkeuren bewerken voor",
  "Choose a player": "Kies een speler",
  "Choose a player to edit their preferences.": "Kies een speler om diens voorkeuren te bewerken.",
  "Scroll sideways to see all players.": "Veeg zijwaarts om alle spelers te zien.",
  Favorite: "Favoriet",
  "Add players and setlist parts first.": "Voeg eerst spelers en partijen toe.",
  "Piece / part": "Stuk / partij",
  " (you)": " (jij)",
  "Assign {player} to {part} in {entry}": "{player} toewijzen aan {part} in {entry}",
  Assigned: "Toegewezen",
  "Not assigned": "Niet toegewezen",
  "No preference": "Geen voorkeur",
  "Keen to play": "Speel ik graag",
  "Happy to play": "Speel ik prima",
  "Prefer not to": "Liever niet",
  Unavailable: "Niet beschikbaar",
  "{player} preference for {part}": "Voorkeur van {player} voor {part}",
  "{player} preference for {part} in {entry}": "Voorkeur van {player} voor {part} in {entry}",
  "Preference note for {name}": "Voorkeurnotitie voor {name}",
  "Preference note for {player}, {part} in {entry}":
    "Voorkeurnotitie van {player} voor {part} in {entry}",
  "Save note": "Notitie opslaan",
  "+ Add note": "+ Notitie toevoegen",
  "Concert details": "Concertgegevens",
  Name: "Naam",
  Date: "Datum",
  "Default floorplan": "Standaard podiumplan",
  None: "Geen",
  "Changes arrived while this form was open. Reopen this tab to load the latest details before saving.":
    "Er zijn wijzigingen binnengekomen terwijl dit formulier openstond. Open dit tabblad opnieuw om de laatste gegevens te laden voordat je opslaat.",
  "Save details": "Gegevens opslaan",
  "No floorplans yet": "Nog geen podiumplannen",
  "New floorplan name": "Naam van het nieuwe podiumplan",
  "Another stage setup": "Een andere podiumopstelling",
  "Rename floorplan": "Podiumplan hernoemen",
  Rename: "Hernoemen",
  "Create a floorplan to begin": "Maak eerst een podiumplan",
  Chair: "Stoel",
  Stand: "Lessenaar",
  Square: "Vierkant",
  Rectangle: "Rechthoek",
  "Melodic instrument": "Melodisch instrument",
  Player: "Speler",
  Piece: "Stuk",
  Object: "Object",
  Preference: "Voorkeur",
  Assignment: "Toewijzing",
  Label: "Label",
  "Stage label": "Podiumlabel",
  "Main stage": "Hoofdpodium",
  Audience: "Publiek",
  "Show gridlines": "Rasterlijnen tonen",
  "Zoom in": "Inzoomen",
  "Zoom out": "Uitzoomen",
  "Reset zoom": "Zoom herstellen",
  "Audience at the bottom. Drag objects to move them; select one to resize or rotate it using the handles.":
    "Het publiek zit onderaan. Sleep objecten om ze te verplaatsen; selecteer een object om het met de handvatten te vergroten, verkleinen of draaien.",
  "Select an object on stage or from the list below.":
    "Selecteer een object op het podium of in de lijst hieronder.",
  "Audience at the bottom. Drag objects to position them; select one to edit its details. Different pieces can use different floorplans.":
    "Het publiek zit onderaan. Sleep objecten naar hun plek en selecteer ze om details te bewerken. Verschillende stukken kunnen verschillende podiumplannen gebruiken.",
  "Object details": "Objectgegevens",
  "Select an object on stage or from the list below. Player placements don’t change musical assignments.":
    "Selecteer een object op het podium of in de lijst hieronder. Spelers verplaatsen verandert de partijverdeling niet.",
  "stage objects": "podiumobjecten",
  "Player (optional)": "Speler (optioneel)",
  "No player": "Geen speler",
  "Part (optional)": "Partij (optioneel)",
  "No part": "Geen partij",
  Width: "Breedte",
  Height: "Hoogte",
  Rotation: "Rotatie",
  "Save object": "Object opslaan",
  "Shared changes arrived. Your draft is preserved; reload before saving.":
    "Er zijn gedeelde wijzigingen binnengekomen. Je concept is bewaard; laad het object opnieuw voordat je opslaat.",
  "Reload object": "Object opnieuw laden",
  "Loading floorplan editor…": "Podiumeditor laden…",
  "This concert link is invalid.": "Deze concertlink is ongeldig.",
  "Open with the full sharing link": "Open de volledige gedeelde link",
  "This address is missing its sharing key. Ask your group for the full link, including the portion after #.":
    "De toegangssleutel ontbreekt in dit adres. Vraag je groep om de volledige link, inclusief het gedeelte na #.",
  "Sharing key": "Toegangssleutel",
  "Paste sharing key": "Plak de toegangssleutel",
  Open: "Openen",
  "Could not open concert": "Concert openen is niet gelukt",
  "Try again": "Opnieuw proberen",
  "Loading your concert…": "Je concert laden…",
  "Concert workspace": "Concertwerkruimte",
  "Date to be decided": "Datum nog te bepalen",
  players: "spelers",
  "Everyone can edit": "Iedereen kan bewerken",
  "I’m playing as": "Ik speel als",
  "Choose your name": "Kies je naam",
  Copied: "Gekopieerd",
  "Share concert": "Concert delen",
  "Saving…": "Opslaan…",
  "Updates disconnected. Your view may be out of date.":
    "Verbinding voor updates verbroken. Je overzicht is mogelijk verouderd.",
  "Saved · Checking for changes every 2 seconds · Revision {revision}":
    "Opgeslagen · Elke 2 seconden controleren op wijzigingen · Versie {revision}",
  Refresh: "Vernieuwen",
  Dismiss: "Sluiten",
  Setlist: "Setlist",
  Players: "Spelers",
  Preferences: "Voorkeuren",
  Assignments: "Partijverdeling",
  Details: "Gegevens",
  History: "Geschiedenis",
  "Recent changes": "Recente wijzigingen",
  "Undo last edit": "Laatste wijziging ongedaan maken",
  "Undo restores the most recent shared edit, including deleted items. Names aren’t verified, so edits aren’t attributed to people.":
    "Ongedaan maken herstelt de laatste gedeelde wijziging, inclusief verwijderde items. Namen zijn niet geverifieerd, dus wijzigingen worden niet aan personen gekoppeld.",
  "Loading history…": "Geschiedenis laden…",
  "Page not found": "Pagina niet gevonden",
  "Go home": "Naar de startpagina",
  "Something went wrong": "Er ging iets mis",
  "An unexpected error occurred.": "Er is een onverwachte fout opgetreden.",
  "Browser storage is unavailable.": "Browseropslag is niet beschikbaar.",
  "Browser storage is unavailable. Keep a copy of the concert link.":
    "Browseropslag is niet beschikbaar. Bewaar een kopie van de concertlink.",
  "Could not remove the shortcut from browser storage.":
    "De snelkoppeling kon niet uit de browseropslag worden verwijderd.",
  "Browser storage is unavailable. Keep the full sharing link to reopen this concert.":
    "Browseropslag is niet beschikbaar. Bewaar de volledige gedeelde link om dit concert opnieuw te openen.",
  "Could not save your shortcut in this browser. Keep a copy of the sharing link.":
    "De snelkoppeling kon niet in deze browser worden opgeslagen. Bewaar een kopie van de gedeelde link.",
  "Your player selection could not be remembered on this device.":
    "Je spelerskeuze kon niet op dit apparaat worden onthouden.",
  "Could not copy automatically. Your sharing link: {link}":
    "Automatisch kopiëren is niet gelukt. Je gedeelde link: {link}",
  "Saved concert shortcuts are unreadable. Browser storage can be cleared to reset them.":
    "De opgeslagen concertsnelkoppelingen zijn onleesbaar. Wis de browseropslag om ze opnieuw in te stellen.",
  "Saved group shortcuts are unreadable. Browser storage can be cleared to reset them.":
    "De opgeslagen groepssnelkoppelingen zijn onleesbaar. Wis de browseropslag om ze opnieuw in te stellen.",
  "The concert has not loaded yet.": "Het concert is nog niet geladen.",
  "The request failed.": "Het verzoek is mislukt.",
  "Invalid input.": "Ongeldige invoer.",
  "A sharing key is required.": "Een toegangssleutel is vereist.",
  "The sharing key is malformed.": "De toegangssleutel heeft een ongeldig formaat.",
  "Concert not found or the sharing key is invalid.":
    "Het concert is niet gevonden of de toegangssleutel is ongeldig.",
  "Someone else saved an edit first. Refresh and try again.":
    "Iemand anders heeft eerst een wijziging opgeslagen. Vernieuw en probeer opnieuw.",
  "This concert changed. Refresh and try your edit again.":
    "Dit concert is gewijzigd. Vernieuw en probeer je wijziging opnieuw.",
  "The concert changed. Refresh before undoing.":
    "Het concert is gewijzigd. Vernieuw voordat je een wijziging ongedaan maakt.",
  "The concert is being edited. Please try again.":
    "Het concert wordt momenteel bewerkt. Probeer opnieuw.",
  "The concert could not be saved or loaded. Please try again.":
    "Het concert kon niet worden opgeslagen of geladen. Probeer opnieuw.",
  "There is no edit to undo.": "Er is geen wijziging om ongedaan te maken.",
  "This edit affects too many items. Delete smaller groups first.":
    "Deze wijziging raakt te veel items. Verwijder eerst kleinere groepen.",
  "This edit is too large to save safely. Edit fewer items at once.":
    "Deze wijziging is te groot om veilig op te slaan. Bewerk minder items tegelijk.",
  "An existing item cannot change its type.":
    "Het type van een bestaand item kan niet worden gewijzigd.",
  "That item no longer exists.": "Dat item bestaat niet meer.",
  "Reordering must include every setlist entry exactly once.":
    "Bij het herschikken moet elk setlistitem precies één keer voorkomen.",
  "This player already has an item for that part.":
    "Deze speler heeft al een item voor die partij.",
  "The referenced {kind} does not exist.": "De gekoppelde {kind} bestaat niet.",
  "Saved {kind}": "{kind} opgeslagen",
  "Deleted item and dependent references": "Item en afhankelijke verwijzingen verwijderd",
  "Reordered setlist": "Setlist opnieuw geordend",
  "Updated concert details": "Concertgegevens bijgewerkt",
  "Undid revision {revision}": "Versie {revision} ongedaan gemaakt",
  "Treat the panda to a coffee": "Trakteer de panda op een koffie",
  "Treat the panda to a": "Trakteer de panda op een",
  "Conducting all day is thirsty work. A coffee makes the panda very happy.":
    "De hele dag dirigeren is dorstig werk. Van een koffie wordt de panda heel blij.",
  Espresso: "Espresso",
  "Coffee and croissant": "Koffie met croissant",
  "Coffee and cake": "Koffie met taart",
  "Quick pick-me-up": "Snelle oppepper",
  "Crumbs included": "Inclusief kruimels",
  "Pure panda bliss": "Puur pandageluk",
  "The panda is wide awake and conducting at double tempo!":
    "De panda is klaarwakker en dirigeert op dubbel tempo!",
  "The panda is covered in crumbs and could not be happier.":
    "De panda zit onder de kruimels en kan niet gelukkiger zijn.",
  "Cake too?! The panda is doing a happy dance on the podium.":
    "Ook taart?! De panda doet een vreugdedansje op het podium.",
  "The panda is speechless. Thank you so much!": "De panda is sprakeloos. Heel erg bedankt!",
  "Choose your own amount": "Kies je eigen bedrag",
  "Payments are handled securely by Mollie.": "Betalingen worden veilig afgehandeld door Mollie.",
  "The coffee payment link is not set up yet.": "De betaallink voor koffie is nog niet ingesteld.",
  "Order up!": "Bestelling is klaar!",
  "Give feedback": "Feedback geven",
  "Have a tip on how the panda can help you better? He'd love to hear from you!":
    "Heb je een tip hoe de panda je beter kan helpen? Hij hoort graag van je!",
  "Your tip": "Jouw tip",
  "I'd love it if the panda could…": "Ik zou het fijn vinden als de panda…",
  "Name (optional)": "Naam (optioneel)",
  "Email (optional)": "E-mail (optioneel)",
  "Leave your email if you'd like the panda to write back.":
    "Laat je e-mailadres achter als je wilt dat de panda terugschrijft.",
  "Send to the panda": "Stuur naar de panda",
  "Thank you, {name}! The panda is reading your note with a big smile.":
    "Dankjewel, {name}! De panda leest je bericht met een grote glimlach.",
  "Thank you! The panda is reading your note with a big smile.":
    "Dankjewel! De panda leest je bericht met een grote glimlach.",
  "Your message is on its way to the panda's inbox.":
    "Je bericht is onderweg naar de inbox van de panda.",
  "Send another tip": "Nog een tip sturen",
  "Your feedback could not be sent. Please try again.":
    "Je feedback kon niet worden verzonden. Probeer het opnieuw.",
  "Feedback is not available right now.": "Feedback is op dit moment niet beschikbaar.",
  "Thank you!": "Dankjewel!",
  "The panda is buzzing.": "De panda zoemt van energie.",
  "Your coffee just arrived on the podium. The panda took one sip and is now conducting at double tempo.":
    "Je koffie is net op het podium aangekomen. De panda nam één slok en dirigeert nu op dubbel tempo.",
  "Thanks for keeping PodiumPanda free for every group and orchestra.":
    "Bedankt dat je PodiumPanda gratis houdt voor elke groep en elk orkest.",
  "Back to the music": "Terug naar de muziek",
  "Click Track": "Click Track",
  "Click sound": "Klikgeluid",
  "Count-in": "Inleiding",
  "accel.": "accel.",
  "rit.": "rit.",
  "Insert example": "Voorbeeld invoegen",
  "Notation help": "Uitleg notatie",
  "Back to the app": "Terug naar de app",
  To: "Naar",
  "Open on a separate page": "Open op een aparte pagina",
  "Each line is a header, a section row or a comment.":
    "Elke regel is een kopregel, een sectieregel of commentaar.",
  "Optional name, used for the downloaded files.":
    "Optionele naam, gebruikt voor de gedownloade bestanden.",
  "Bars of count-in before bar 1, from 0 to 8. It sounds slightly lower.":
    "Inleidende maten voor maat 1, van 0 tot 8. Het klinkt iets lager.",
  "Total number of bars, not counting the count-in.":
    "Totaal aantal maten, zonder de inleidende maten.",
  "Section row: from this bar on, use this time signature and tempo. The first row must be bar 1. The tempo is always in quarter notes per minute.":
    "Sectieregel: vanaf deze maat gelden deze maatsoort en dit tempo. De eerste regel moet maat 1 zijn. Het tempo is altijd in kwartnoten per minuut.",
  "Gradual tempo change: the tempo moves in a straight line up to the next row, or to the end of the track.":
    "Geleidelijke tempowijziging: het tempo loopt in een rechte lijn tot de volgende regel, of tot het einde van het spoor.",
  "Fermata: in bar 8, beat 3 is held for 2 extra seconds before the next click. The seconds are optional (2 by default). MIDI files hold at most about 16 seconds.":
    "Fermate: in maat 8 wordt tel 3 nog 2 extra seconden aangehouden voor de volgende klik. De seconden zijn optioneel (standaard 2). MIDI-bestanden houden maximaal ongeveer 16 seconden aan.",
  "Lines starting with # are ignored.": "Regels die met # beginnen worden genegeerd.",
  "The click follows the bottom number of the time signature: 6/8 gives six clicks per bar, with an accent on the first. Imported scores keep their repeats, endings and jumps, so the click follows the played order. Fermatas, caesuras, tempo changes, swing and additive meters in imported scores are kept where the file describes them. Exports include the count-in.":
    "De klik volgt het onderste getal van de maatsoort: 6/8 geeft zes klikken per maat, met een accent op de eerste. Geïmporteerde partituren behouden hun herhalingen, eindes en sprongen, zodat de klik de gespeelde volgorde volgt. Fermates, cesuren, tempowisselingen, swing en additieve maatsoorten in geïmporteerde partituren blijven behouden voor zover het bestand ze beschrijft. Exports bevatten de inleidende maten.",
  "Optional row settings: group splits the bar into pulses (3+3 clicks twice in 6/8), sub adds soft subdivisions, swing delays the off-beat of a pair (50-90%), accent sets the strength of each pulse from 0 (silent) to 3.":
    "Optionele rij-instellingen: group verdeelt de maat in pulsen (3+3 klikt twee keer in 6/8), sub voegt zachte onderverdelingen toe, swing vertraagt de tweede noot van een paar (50-90%), accent bepaalt de sterkte van elke puls van 0 (stil) tot 3.",
  "Tempo change inside bar 12, from beat 3 on. Optionally with a gradual change.":
    "Tempowisseling binnen maat 12, vanaf tel 3. Eventueel geleidelijk.",
  "Repeat bars 24 to 36 two more times (once by default). 36-24 also works.":
    "Herhaal maat 24 tot 36 nog twee keer (standaard één keer). 36-24 werkt ook.",
  "Volta ending: bar 35 is only played on passes 1 and 2. Use 35-36 for a range.":
    "Volta-einde: maat 35 wordt alleen in doorgang 1 en 2 gespeeld. Gebruik 35-36 voor een bereik.",
  "Navigation marks. Only one of each is supported.":
    "Navigatietekens. Van elk wordt er één ondersteund.",
  "D.S. (or dc) from bar 40, optionally al fine or al coda.":
    "D.S. (of dc) vanaf maat 40, eventueel al fine of al coda.",
  "Short pause (//) after beat 8. Use a beat number or end.":
    "Korte pauze (//) na tel 8. Gebruik een telnummer of end.",
  "rit., rall., accel. and molto variants change the tempo over the bars, to a percentage or a tempo. a tempo: 21 restores the original tempo.":
    "rit., rall., accel. en molto-varianten wijzigen het tempo over de maten, naar een percentage of tempo. a tempo: 21 herstelt het oorspronkelijke tempo.",
  "Copy share link": "Deellink kopiëren",
  "Link copied": "Link gekopieerd",
  "This share link could not be read.": "Deze deellink kan niet gelezen worden.",
  "Could not copy the share link.": "De deellink kon niet gekopieerd worden.",
  "al Fine": "al Fine",
  "al Coda": "al Coda",
  Classic: "Klassiek",
  "Wood block": "Woodblock",
  "Digital beep": "Digitale piep",
  "Soft tick": "Zachte tik",
  Cowbell: "Koebel",
  "Your sound choice could not be saved on this device.":
    "Je geluidskeuze kon niet op dit apparaat worden opgeslagen.",
  "Your sound choice could not be saved to your account.":
    "Je geluidskeuze kon niet in je account worden opgeslagen.",
  "Your theme choice could not be saved to your account.":
    "Je themakeuze kon niet in je account worden opgeslagen.",
  "Your tuner settings could not be saved to your account.":
    "Je stemapparaatinstellingen konden niet in je account worden opgeslagen.",
  "Could not save the click track to your account.":
    "Het klikspoor kon niet in je account worden opgeslagen.",
  "Could not load the click track saved to your account.":
    "Het klikspoor uit je account kon niet worden geladen.",
  "Could not save the click track on this device.":
    "Het klikspoor kon niet op dit apparaat worden opgeslagen.",
  "Your wheel could not be saved to your account.":
    "Je rad kon niet in je account worden opgeslagen.",
  "Calibration could not be saved to your account.":
    "De kalibratie kon niet in je account worden opgeslagen.",
  "Open a score or MIDI file": "Open een partituur of MIDI-bestand",
  "MIDI, MuseScore (.mscz, .mscx) and MusicXML (.mxl, .musicxml). Files stay on this device.":
    "MIDI, MuseScore (.mscz, .mscx) en MusicXML (.mxl, .musicxml). Bestanden blijven op dit apparaat.",
  "{bars} bars · {duration}": "{bars} maten · {duration}",
  "Stop click track": "Stop klikspoor",
  "Play click track": "Speel klikspoor af",
  "Start at bar": "Start bij maat",
  Bar: "Maat",
  "That bar is beyond the end of the track.": "Die maat ligt voorbij het einde van het spoor.",
  "This file could not be read.": "Dit bestand kon niet worden gelezen.",
  "This is not a MIDI file.": "Dit is geen MIDI-bestand.",
  "No bars were found in this file.": "Er zijn geen maten gevonden in dit bestand.",
  "No score was found in this MuseScore file.": "Geen partituur gevonden in dit MuseScore-bestand.",
  "No music was found in this MuseScore file.": "Geen muziek gevonden in dit MuseScore-bestand.",
  "No music was found in this MusicXML file.": "Geen muziek gevonden in dit MusicXML-bestand.",
  "No score was found inside this MuseScore file.":
    "Geen partituur gevonden in dit MuseScore-archief.",
  "No score was found inside this MusicXML file.":
    "Geen partituur gevonden in dit MusicXML-archief.",
  "Only partwise MusicXML scores are supported.":
    "Alleen partwise MusicXML-partituren worden ondersteund.",
  "MIDI files with SMPTE timing are not supported.":
    "MIDI-bestanden met SMPTE-timing worden niet ondersteund.",
  "Unsupported file type. Use MIDI, MusicXML or MuseScore files.":
    "Niet-ondersteund bestandstype. Gebruik MIDI-, MusicXML- of MuseScore-bestanden.",
} satisfies Record<string, string>;

const translations = new Map<string, string>(Object.entries(dutch));
export function translate(
  locale: Locale,
  key: string,
  values: Record<string, string | number> = {},
) {
  const message = locale === "nl" ? (translations.get(key) ?? key) : key;
  return message.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
}

export function translateDynamic(locale: Locale, message: string) {
  const references = /^The referenced (player|entry|part|floorplan) does not exist\.$/.exec(
    message,
  );
  const kinds: Record<string, string> = {
    player: "Player",
    entry: "Piece",
    part: "Part",
    floorplan: "Floorplan",
    object: "Object",
    preference: "Preference",
    assignment: "Assignment",
    runSheetItem: "Run sheet item",
  };
  if (references)
    return translate(locale, "The referenced {kind} does not exist.", {
      kind: translate(locale, kinds[references[1]]),
    });
  const saved = /^Saved (\w+)$/.exec(message);
  if (saved)
    return translate(locale, "Saved {kind}", {
      kind: translate(locale, kinds[saved[1]] ?? saved[1]),
    });
  const undone = /^Undid revision (\d+)$/.exec(message);
  if (undone) return translate(locale, "Undid revision {revision}", { revision: undone[1] });
  const copied = /^Could not copy automatically\. Your sharing link: (.+)$/.exec(message);
  if (copied)
    return translate(locale, "Could not copy automatically. Your sharing link: {link}", {
      link: copied[1],
    });
  return translate(locale, message);
}
