// Registry of official directory sources. Only official government sites belong here:
// never news sites, social media or search-engine image results.
import { nationalAssembly, senate } from './parliament.mjs';
import { assemblyAdapters } from './county-assembly.mjs';

export const ADAPTERS = [nationalAssembly, senate, ...assemblyAdapters];

/**
 * Sources we know about but cannot fetch automatically, with the reason. They appear in the
 * coverage report so gaps are visible; their seats are filled through the CSV import
 * (which goes through the same review queue).
 */
export const UNAVAILABLE_SOURCES = [
  { id: 'cog-governors', label: 'Council of Governors · current governors', offices: ['Governor'], url: 'https://cog.go.ke/current-governors/', reason: 'cog.go.ke robots.txt disallows all automated access. Add Governors from each county government site with the CSV import.' },
  { id: 'iebc-gazette', label: 'IEBC results and Kenya Gazette notices', offices: ['Governor', 'Senator', 'Woman Representative', 'MP', 'MCA'], url: 'https://new.kenyalaw.org/gazettes/', reason: 'By-elections, vacancies and nominations are published as PDFs. Add changes with the CSV import and link the Gazette notice as the source.' }
];
