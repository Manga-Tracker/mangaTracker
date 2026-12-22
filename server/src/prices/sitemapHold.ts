// Volume pages Google is still rechecking. Volume pages left the sitemap on
// 2026-12-21: in Search Console's two months they were 78% of it but 5% of
// the times the site was shown in Google (2 clicks), while the after-the-
// anime pages were 6% of it and 77% of the times shown. They stay live and
// linked from their series' pages; the sitemap now points Google at the
// pages people search for.
//
// These are the 67 volume pages in the "Soft 404" fix Google started
// validating that day. Kept in the sitemap so Google comes back to them
// while it checks. Once Search Console shows that validation as passed (or
// failed), this list can go.
const ISBNS_AND_SLUGS = `
9780316296465/sword-art-online-aincrad-vol-1
9781421520780/rurouni-kenshin-vizbig-edition
9781421520803/rurouni-kenshin-meiji-swordsman-romantic-story
9781974712403/we-never-learn-vol-11
9781421505398/from-far-away-volume-12-from-far-away
9781974701001/my-hero-academia-vol-15
9780099504122/tsubasa-reservoir-chronicle-vol-1
9781595324108/gto-vol-22
9781421595702/magi-the-labyrinth-of-magic-vol-22
9781974770991/centuria-vol-4
9781974711697/haikyu-vol-37
9781612625485/attack-on-titan-vol-9
9781595828460/gantz-volume-20
9781506711980/berserk-deluxe-volume-1
9781421506081/black-cat-volume-4
9781975329136/accel-world-vol-8
9781421559513/magi-the-labyrinth-of-magic-vol-1
9780316239271/until-death-do-us-part-vol-5
9781974744725/the-way-of-the-househusband-vol-11
9781975300951/kieli-light-novel-vol-4
9781974723416/demon-slayer-kimetsu-no-yaiba-vol-22
9781974748778/fool-night-vol-2
9780316374149/fullmetal-alchemist-vol-11
9781421532837/inuyasha-light-novel-vol-4
9781421504605/fullmetal-alchemist-vol-9
9781632367297/that-time-i-got-reincarnated-as-a-slime-vol-8
9798897225460/hunter-x-hunter-vol-13
9781974701407/boruto-naruto-next-generations-04
9781646093038/my-dress-up-darling-vol-12
9781642730999/the-new-gate-volume-3
9781975373948/a-bride-s-story-vol-14
9781591166788/inuyasha-vol-19
9781974751310/dandadan-vol-10
9781646514489/attack-on-titan-1
9781421577449/vagabond-37
9781974770793/blue-box-vol-22
9781685792541/the-dangers-in-my-heart-vol-3
9781421516592/shaman-king-vol-17
9781421580395/tokyo-ghoul-vol-4
9781648274268/trapped-in-a-dating-sim-the-world-of-otome-games-is-tough-for-mobs-vol-1
9781421510736/hunter-x-hunter-vol-17
9781421534718/one-piece-55
9781591161059/wedding-peach-volume-3-wedding-peach
9781648278006/i-m-in-love-with-the-villainess-vol-1
9780316473088/delicious-in-dungeon-vol-2
9781421513591/gin-tama-vol-2
9781506704425/berserk-vol-29
9781421539621/fullmetal-alchemist-vol-26
9781421591667/bleach-72
9780316363921/overlord-light-novel-vol-2
9781941220320/knights-of-sidonia-vol-13
9781421506784/shaman-king-vol-11
9798888771136/i-can-t-say-no-to-the-lonely-girl-5
9781593071967/trigun-maximum-vol-1
9781421574431/firefighter-daigo-of-fire-company-m-vol-8
9781593076740/trigun-maximum
9798855415803/konosuba-god-s-blessing-on-this-wonderful-world-light-novel-vol-9
9781974738595/call-of-the-night-vol-12
9781646518401/wind-breaker-6
9781612629162/attack-on-titan-junior-high-vol-1
9781974714902/golden-kamuy-vol-18
9781421502762/rurouni-kenshin-volume-23
9781421540788/claymore-volume-19
9781626920460/monster-musume-vol-4
9781974761432/firefly-wedding-vol-6
9781421523958/gin-tama-vol-11
9781974731077/blue-exorcist-vol-27
`;

// each as its page's address, exactly as Google has it
export const VOLUMES_BEING_RECHECKED = ISBNS_AND_SLUGS.trim()
  .split("\n")
  .map((line) => `/prices/${line.trim()}`);
