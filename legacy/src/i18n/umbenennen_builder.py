# Seitenleisten-Reiter „Builder“ heißt jetzt „Repertoire“. (de_alt, de_neu, en_alt, en_neu) –
# angewandt auf die Quelle (einmalig) und in baue_tabelle.py auf die Übersetzungstabelle.
R = [
    ("Builder → ", "Repertoire → ", "Builder → ", "Repertoire → "),
    ("Builder › ", "Repertoire › ", "Builder › ", "Repertoire › "),
    ("<b>Builder</b>", "<b>Repertoire</b>", "<b>Builder</b>", "<b>Repertoire</b>"),
    ("<b>Builder-Symbol</b>", "<b>Repertoire-Symbol</b>", "<b>Builder icon</b>", "<b>Repertoire icon</b>"),
    ("(Reiter Builder)", "(Reiter Repertoire)", "(Builder tab)", "(Repertoire tab)"),
    ("'Builder: ", "'Repertoire: ", "Builder: ", "Repertoire: "),
    ("Builder: ", "Repertoire: ", "Builder: ", "Repertoire: "),
    ("Trainer, Analyse, Builder, Partien, Export", "Trainer, Analyse, Repertoire, Partien, Export",
     "Trainer, Analysis, Builder, Games, Export", "Trainer, Analysis, Repertoire, Games, Export"),
    ("Statistik-Grundlage des Builders", "Statistik-Grundlage von „Neue Stellungen“",
     "the Builder's statistics basis", "the statistics basis of “New positions”"),
    ("Wie im Builder", "Wie unter „Neue Stellungen“", "As in the Builder", "As under “New positions”"),
    ("wie im Builder", "wie unter „Neue Stellungen“", "as in the Builder", "as under “New positions”"),
    ("im Builder und Editor", "unter „Neue Stellungen“ und im Editor", "in the Builder and editor",
     "under “New positions” and in the editor"),
    ("Bewertungen im Builder", "Bewertungen unter Repertoire", "evaluations in the Builder", "evaluations under Repertoire"),
    ("Builder unter „Repertoire-Dateien ▾“", "unter Repertoire › Neue Stellungen bei „Repertoire-Dateien ▾“",
     "Builder under “Repertoire files ▾”", "under Repertoire › New positions at “Repertoire files ▾”"),
    ("im Builder", "im Programm", "in the Builder", "in the program"),
    ("Editor, Builder und Merger", "Editor, Neue Stellungen und Merger", "editor, Builder and merger",
     "editor, New positions and merger"),
]

# Nutzer, 2026-12-08 (Entscheidung): Trainer-Unterreiter „Wiederholen“ heißt jetzt „Eröffnungen“ (engl. „Openings“)
W = [
    ("<a href='#trainer'>Wiederholen</a> deines Repertoires mit Spaced Repetition",
     "<a href='#trainer'>Eröffnungen</a>: dein Repertoire mit Spaced Repetition",
     "<a href='#trainer'>review</a> your repertoire with spaced repetition",
     "<a href='#trainer'>Openings</a>: your repertoire with spaced repetition"),
    (">Wiederholen</a>", ">Eröffnungen</a>", ">Review</a>", ">Openings</a>"),
    ("„Wiederholen“ täglich", "„Eröffnungen“ täglich", "“Review” adds", "“Openings” adds"),
    ("Trainer: Wiederholen und kritische Stellungen", "Trainer: Eröffnungen und kritische Stellungen",
     "Trainer: review and critical positions", "Trainer: openings and critical positions"),
    ("Trainer → Wiederholen", "Trainer → Eröffnungen", "Trainer → Review", "Trainer → Openings"),
    ("Trainer (Wiederholen, Kritisch, Taktik)", "Trainer (Eröffnungen, Kritisch, Taktik)",
     "Trainer (review, critical, tactics)", "Trainer (openings, critical, tactics)"),
    ("Wiederholen: deine Repertoire-Stellungen", "Eröffnungen: deine Repertoire-Stellungen",
     "Review: your repertoire positions", "Openings: your repertoire positions"),
]
R = R + W
