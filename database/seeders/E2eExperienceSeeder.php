<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Experience;
use Illuminate\Database\Seeder;

/**
 * Seeds a fictional career for the Playwright suite.
 *
 * The CV page only shows its markup when there are records. With an empty table it renders its empty
 * state, the axe-core scan finds nothing to check, and the suite stays green while the page goes
 * unverified. Exactly the trap documented on E2eSiteIdentitySeeder.
 *
 * As long and as awkward as a real career can be (LUMN-175): eight positions, one of them held beside the
 * others, names of several words, a name of a single word wider than a station, a position without a place,
 * one with a story and no achievements, one with nothing but its title. A page that holds with these holds
 * with the real ones.
 *
 * Values are fictional: no personal data belongs in a versioned seeder, and the
 * tests only care about shape. Specs must never delete these rows.
 */
class E2eExperienceSeeder extends Seeder
{
    private const string STORY = "Une accroche de démonstration, assez longue pour tenir sur deux ou trois lignes.\n\n"
        ."Un premier paragraphe de démonstration. Il raconte ce qu'était le poste, ce qu'on y trouvait en arrivant, et ce qu'il a fallu comprendre avant d'y toucher. Il est aussi long que ceux d'un vrai parcours, parce qu'une page qui tient avec trois mots ne prouve rien.\n\n"
        .'Un second paragraphe de démonstration. Il dit ce qui a changé ensuite, et ce qui est resté.';

    private const string ACHIEVEMENTS = "- Une première réalisation de démonstration, décrite sur plus d'une ligne pour voir comment elle se replie\n"
        ."- Anticonstitutionnellement, interdépartementalisation, hexakosioihexekontahexaphobie\n"
        ."- Une troisième\n- Une quatrième, avec une API / un framework / une base de données";

    /** @var list<array{string, string, string, string|null, string, string|null, string|null, string|null}> */
    private const array CAREER = [
        ['e2e-first-2005', 'Ostrava', 'Trainee', null, '2005-01-01', '2006-12-31', null, null],
        ['e2e-public-2007', "Groupement d'intérêt public des archives départementales du Nord", 'Assistant Archivist', null, '2007-02-01', '2008-12-31', 'Une seule phrase, sans accroche.', '- Une seule réalisation'],
        ['e2e-steamship-2009', 'Donaudampfschifffahrtsgesellschaft', 'Schifffahrtselektrizitätenhauptbetriebswerkbauunterbeamter', 'Wien', '2009-01-01', '2010-12-31', self::STORY, null],
        ['e2e-capitals-2011', 'WWWWWWWW MMMMMMMM WWWWWWWW', 'Full Stack Web Developer / Designer, Legacy Platforms', 'Llanfairpwllgwyngyll', '2011-01-01', '2012-12-31', self::STORY, self::ACHIEVEMENTS],
        ['e2e-brief-2013', 'Vantarel Engineering Solutions', 'Developer', 'Testville', '2013-05-01', '2013-08-31', self::STORY, self::ACHIEVEMENTS],
        ['e2e-beside-2014', 'Atelier (self-employed)', 'Owner', 'Testville', '2014-01-01', null, self::STORY, self::ACHIEVEMENTS],
        ['e2e-meridian-2015', 'MERIDIAN SYSTEMS ENGINEERING', 'Principal Web Engineer', 'Testville', '2015-01-01', '2020-01-31', self::STORY, self::ACHIEVEMENTS],
        ['e2e-test-employer-2020', 'E2E Test Employer', 'E2E Test Position', 'Testville', '2020-01-01', null, self::STORY, self::ACHIEVEMENTS],
    ];

    public function run(): void
    {
        foreach (self::CAREER as [$slug, $employer, $jobTitle, $location, $startedAt, $endedAt, $description, $achievements]) {
            $experience = new Experience([
                'slug' => $slug,
                'employer' => $employer,
                'job_title' => $jobTitle,
                'location' => $location,
                'started_at' => $startedAt,
                'ended_at' => $endedAt,
            ]);

            foreach (array_filter(['description' => $description, 'achievements' => $achievements]) as $field => $prose) {
                $experience->setTranslation($field, 'fr', $prose);
            }

            $experience->save();
        }
    }
}
