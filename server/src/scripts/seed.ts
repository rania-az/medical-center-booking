import bcrypt from 'bcryptjs';
import { execute, pool } from '../db.js';
import { addDays, clinicNow, isoWeekday } from '../lib/time.js';

/**
 * Demo data: 8 specialties × 3 doctors (each with their own profile & working hours),
 * a reception account, patients with medical history and some appointments.
 * All demo accounts share the password below — FOR LOCAL TESTING ONLY.
 */
export const DEMO_PASSWORD = 'Demo1234!';

const specialties = [
  { slug: 'cardiology', el: 'Καρδιολογία', en: 'Cardiology', icon: 'heart-pulse',
    dEl: 'Πρόληψη, διάγνωση και θεραπεία παθήσεων της καρδιάς και των αγγείων.', dEn: 'Prevention, diagnosis and treatment of heart and blood-vessel conditions.' },
  { slug: 'dermatology', el: 'Δερματολογία', en: 'Dermatology', icon: 'scan-face',
    dEl: 'Φροντίδα δέρματος, τριχωτού και νυχιών, έλεγχος σπίλων.', dEn: 'Care for skin, hair and nails, including mole screening.' },
  { slug: 'pediatrics', el: 'Παιδιατρική', en: 'Pediatrics', icon: 'baby',
    dEl: 'Ολοκληρωμένη ιατρική φροντίδα για βρέφη, παιδιά και εφήβους.', dEn: 'Complete medical care for infants, children and teenagers.' },
  { slug: 'orthopedics', el: 'Ορθοπαιδική', en: 'Orthopedics', icon: 'bone',
    dEl: 'Παθήσεις οστών, αρθρώσεων, συνδέσμων και αθλητικές κακώσεις.', dEn: 'Bones, joints, ligaments and sports injuries.' },
  { slug: 'ophthalmology', el: 'Οφθαλμολογία', en: 'Ophthalmology', icon: 'eye',
    dEl: 'Εξέταση όρασης, γλαύκωμα, καταρράκτης και παθήσεις αμφιβληστροειδούς.', dEn: 'Vision tests, glaucoma, cataract and retina conditions.' },
  { slug: 'gynecology', el: 'Γυναικολογία', en: 'Gynecology', icon: 'flower',
    dEl: 'Γυναικολογικός έλεγχος, παρακολούθηση κύησης και αναπαραγωγική υγεία.', dEn: 'Gynecological check-ups, pregnancy monitoring and reproductive health.' },
  { slug: 'neurology', el: 'Νευρολογία', en: 'Neurology', icon: 'brain',
    dEl: 'Διαταραχές του νευρικού συστήματος: πονοκέφαλοι, επιληψία, νευροπάθειες.', dEn: 'Nervous system disorders: headaches, epilepsy, neuropathies.' },
  { slug: 'ent', el: 'Ωτορινολαρυγγολογία', en: 'ENT (Otolaryngology)', icon: 'ear',
    dEl: 'Παθήσεις αυτιών, μύτης, λαιμού, ιγμορίτιδα και διαταραχές ακοής.', dEn: 'Ear, nose and throat conditions, sinusitis and hearing problems.' },
];

type Block = [number, string, string]; // weekday, start, end
const SCHEDULES: Record<string, Block[]> = {
  morningsWeekdays: [1, 2, 3, 4, 5].map((d) => [d, '08:30', '14:00'] as Block),
  afternoonsWeekdays: [1, 2, 3, 4, 5].map((d) => [d, '15:00', '20:00'] as Block),
  split: [[1, '09:00', '13:00'], [1, '17:00', '20:00'], [3, '09:00', '13:00'], [3, '17:00', '20:00'], [5, '09:00', '14:00']],
  tueThuSat: [[2, '10:00', '18:00'], [4, '10:00', '18:00'], [6, '09:00', '13:00']],
  monWedFri: [[1, '10:00', '17:00'], [3, '10:00', '17:00'], [5, '10:00', '17:00']],
  fullWeek: [1, 2, 3, 4, 5].map((d) => [d, '09:00', '17:00'] as Block),
};

interface DoctorSeed {
  first: string; last: string; email: string; phone: string;
  titleEl: string; titleEn: string; bioEl: string; bioEn: string;
  years: number; office: string; languages: string; fee: number; slot: number; schedule: keyof typeof SCHEDULES;
}

const doctorsBySpecialty: Record<string, DoctorSeed[]> = {
  cardiology: [
    { first: 'Γεώργιος', last: 'Παπαδόπουλος', email: 'g.papadopoulos@medcenter.gr', phone: '2101234501', titleEl: 'Διευθυντής Καρδιολογικού Τμήματος', titleEn: 'Head of Cardiology',
      bioEl: 'Ειδικεύτηκε στο Λονδίνο στην επεμβατική καρδιολογία. Έχει πραγματοποιήσει πάνω από 3.000 στεφανιογραφίες.', bioEn: 'Trained in interventional cardiology in London. Has performed more than 3,000 coronary angiographies.',
      years: 24, office: 'A-101', languages: 'Ελληνικά, English', fee: 70, slot: 30, schedule: 'morningsWeekdays' },
    { first: 'Ελένη', last: 'Κωνσταντίνου', email: 'e.konstantinou@medcenter.gr', phone: '2101234502', titleEl: 'Καρδιολόγος – Υπερηχοκαρδιογραφία', titleEn: 'Cardiologist – Echocardiography',
      bioEl: 'Εξειδίκευση στην υπερηχοκαρδιογραφία και στην πρόληψη καρδιαγγειακών νοσημάτων στις γυναίκες.', bioEn: 'Specialised in echocardiography and cardiovascular prevention in women.',
      years: 12, office: 'A-102', languages: 'Ελληνικά, English, Français', fee: 60, slot: 45, schedule: 'afternoonsWeekdays' },
    { first: 'Νικόλαος', last: 'Βασιλείου', email: 'n.vasileiou@medcenter.gr', phone: '2101234503', titleEl: 'Καρδιολόγος – Αρρυθμίες', titleEn: 'Cardiologist – Arrhythmias',
      bioEl: 'Ασχολείται με τις αρρυθμίες, τα holter ρυθμού και την παρακολούθηση βηματοδοτών.', bioEn: 'Focuses on arrhythmias, Holter monitoring and pacemaker follow-up.',
      years: 8, office: 'A-103', languages: 'Ελληνικά, English, Deutsch', fee: 55, slot: 30, schedule: 'tueThuSat' },
  ],
  dermatology: [
    { first: 'Μαρία', last: 'Ιωάννου', email: 'm.ioannou@medcenter.gr', phone: '2101234511', titleEl: 'Δερματολόγος – Αφροδισιολόγος', titleEn: 'Dermatologist – Venereologist',
      bioEl: 'Ειδική στη χαρτογράφηση σπίλων και στην πρόληψη του μελανώματος.', bioEn: 'Expert in mole mapping and melanoma prevention.',
      years: 15, office: 'B-201', languages: 'Ελληνικά, English', fee: 50, slot: 20, schedule: 'split' },
    { first: 'Αλέξανδρος', last: 'Νικολάου', email: 'a.nikolaou@medcenter.gr', phone: '2101234512', titleEl: 'Δερματολόγος – Laser', titleEn: 'Dermatologist – Laser treatments',
      bioEl: 'Εφαρμόζει θεραπείες laser για ακμή, ουλές και αγγειακές βλάβες.', bioEn: 'Laser therapy for acne, scars and vascular lesions.',
      years: 10, office: 'B-202', languages: 'Ελληνικά, English, Italiano', fee: 60, slot: 30, schedule: 'monWedFri' },
    { first: 'Σοφία', last: 'Γεωργίου', email: 's.georgiou@medcenter.gr', phone: '2101234513', titleEl: 'Παιδοδερματολόγος', titleEn: 'Pediatric Dermatologist',
      bioEl: 'Ατοπική δερματίτιδα και δερματικά προβλήματα σε παιδιά και εφήβους.', bioEn: 'Atopic dermatitis and skin problems in children and teens.',
      years: 6, office: 'B-203', languages: 'Ελληνικά, English', fee: 45, slot: 20, schedule: 'afternoonsWeekdays' },
  ],
  pediatrics: [
    { first: 'Δημήτριος', last: 'Αντωνίου', email: 'd.antoniou@medcenter.gr', phone: '2101234521', titleEl: 'Παιδίατρος', titleEn: 'Pediatrician',
      bioEl: 'Παρακολούθηση ανάπτυξης, εμβολιασμοί και αναπνευστικές λοιμώξεις παιδικής ηλικίας.', bioEn: 'Growth monitoring, vaccinations and childhood respiratory infections.',
      years: 20, office: 'C-301', languages: 'Ελληνικά, English', fee: 50, slot: 20, schedule: 'fullWeek' },
    { first: 'Κατερίνα', last: 'Μιχαηλίδου', email: 'k.michailidou@medcenter.gr', phone: '2101234522', titleEl: 'Παιδίατρος – Νεογνολόγος', titleEn: 'Pediatrician – Neonatologist',
      bioEl: 'Φροντίδα νεογνών και πρόωρων βρεφών, υποστήριξη θηλασμού.', bioEn: 'Care for newborns and premature babies, breastfeeding support.',
      years: 11, office: 'C-302', languages: 'Ελληνικά, English, Español', fee: 55, slot: 30, schedule: 'morningsWeekdays' },
    { first: 'Παναγιώτης', last: 'Δημητρίου', email: 'p.dimitriou@medcenter.gr', phone: '2101234523', titleEl: 'Παιδίατρος – Παιδοαλλεργιολόγος', titleEn: 'Pediatrician – Pediatric Allergist',
      bioEl: 'Τροφικές αλλεργίες, άσθμα και αλλεργική ρινίτιδα στα παιδιά.', bioEn: 'Food allergies, asthma and allergic rhinitis in children.',
      years: 9, office: 'C-303', languages: 'Ελληνικά, English', fee: 60, slot: 30, schedule: 'tueThuSat' },
  ],
  orthopedics: [
    { first: 'Ιωάννης', last: 'Σταυρόπουλος', email: 'i.stavropoulos@medcenter.gr', phone: '2101234531', titleEl: 'Ορθοπαιδικός Χειρουργός – Γόνατο', titleEn: 'Orthopedic Surgeon – Knee',
      bioEl: 'Αρθροσκοπική χειρουργική γόνατος και αποκατάσταση χιαστών συνδέσμων.', bioEn: 'Arthroscopic knee surgery and cruciate ligament reconstruction.',
      years: 18, office: 'D-401', languages: 'Ελληνικά, English', fee: 70, slot: 30, schedule: 'monWedFri' },
    { first: 'Αναστασία', last: 'Λαμπροπούλου', email: 'a.lampropoulou@medcenter.gr', phone: '2101234532', titleEl: 'Ορθοπαιδικός – Αθλητικές Κακώσεις', titleEn: 'Orthopedist – Sports Injuries',
      bioEl: 'Συνεργάτιδα επαγγελματικών αθλητικών ομάδων, κακώσεις ώμου και αστραγάλου.', bioEn: 'Works with professional sports teams; shoulder and ankle injuries.',
      years: 13, office: 'D-402', languages: 'Ελληνικά, English, Deutsch', fee: 65, slot: 30, schedule: 'afternoonsWeekdays' },
    { first: 'Κωνσταντίνος', last: 'Αθανασίου', email: 'k.athanasiou@medcenter.gr', phone: '2101234533', titleEl: 'Ορθοπαιδικός – Σπονδυλική Στήλη', titleEn: 'Orthopedist – Spine',
      bioEl: 'Οσφυαλγία, κήλη μεσοσπονδύλιου δίσκου και σκολίωση.', bioEn: 'Lower back pain, disc herniation and scoliosis.',
      years: 22, office: 'D-403', languages: 'Ελληνικά, English', fee: 80, slot: 45, schedule: 'split' },
  ],
  ophthalmology: [
    { first: 'Χριστίνα', last: 'Παππά', email: 'c.pappa@medcenter.gr', phone: '2101234541', titleEl: 'Οφθαλμίατρος – Καταρράκτης', titleEn: 'Ophthalmologist – Cataract',
      bioEl: 'Χειρουργική καταρράκτη και διαθλαστική χειρουργική με laser.', bioEn: 'Cataract surgery and refractive laser surgery.',
      years: 16, office: 'E-501', languages: 'Ελληνικά, English', fee: 60, slot: 20, schedule: 'morningsWeekdays' },
    { first: 'Θεόδωρος', last: 'Καραγιάννης', email: 't.karagiannis@medcenter.gr', phone: '2101234542', titleEl: 'Οφθαλμίατρος – Γλαύκωμα', titleEn: 'Ophthalmologist – Glaucoma',
      bioEl: 'Διάγνωση και παρακολούθηση γλαυκώματος, οπτικά πεδία, OCT.', bioEn: 'Glaucoma diagnosis and follow-up, visual fields, OCT.',
      years: 27, office: 'E-502', languages: 'Ελληνικά, English, Français', fee: 75, slot: 30, schedule: 'tueThuSat' },
    { first: 'Ευαγγελία', last: 'Ζαχαρίου', email: 'e.zachariou@medcenter.gr', phone: '2101234543', titleEl: 'Παιδοοφθαλμίατρος', titleEn: 'Pediatric Ophthalmologist',
      bioEl: 'Στραβισμός, αμβλυωπία και έλεγχος όρασης σε παιδιά.', bioEn: 'Strabismus, amblyopia and vision screening for children.',
      years: 7, office: 'E-503', languages: 'Ελληνικά, English', fee: 50, slot: 30, schedule: 'afternoonsWeekdays' },
  ],
  gynecology: [
    { first: 'Αικατερίνη', last: 'Σωτηρίου', email: 'a.sotiriou@medcenter.gr', phone: '2101234551', titleEl: 'Μαιευτήρας – Γυναικολόγος', titleEn: 'Obstetrician – Gynecologist',
      bioEl: 'Παρακολούθηση κύησης, προγεννητικός έλεγχος και υπερηχογραφήματα.', bioEn: 'Pregnancy monitoring, prenatal screening and ultrasounds.',
      years: 19, office: 'F-601', languages: 'Ελληνικά, English', fee: 70, slot: 30, schedule: 'fullWeek' },
    { first: 'Βασιλική', last: 'Οικονόμου', email: 'v.oikonomou@medcenter.gr', phone: '2101234552', titleEl: 'Γυναικολόγος – Αναπαραγωγική Ιατρική', titleEn: 'Gynecologist – Reproductive Medicine',
      bioEl: 'Υπογονιμότητα, εξωσωματική γονιμοποίηση και ορμονικές διαταραχές.', bioEn: 'Infertility, IVF and hormonal disorders.',
      years: 14, office: 'F-602', languages: 'Ελληνικά, English, Italiano', fee: 80, slot: 45, schedule: 'monWedFri' },
    { first: 'Μιχάλης', last: 'Τσιρίγος', email: 'm.tsirigos@medcenter.gr', phone: '2101234553', titleEl: 'Γυναικολόγος – Ογκολόγος', titleEn: 'Gynecologic Oncologist',
      bioEl: 'Πρόληψη και αντιμετώπιση γυναικολογικού καρκίνου, κολποσκόπηση.', bioEn: 'Prevention and treatment of gynecological cancer, colposcopy.',
      years: 21, office: 'F-603', languages: 'Ελληνικά, English', fee: 85, slot: 30, schedule: 'split' },
  ],
  neurology: [
    { first: 'Σταύρος', last: 'Μαυρίδης', email: 's.mavridis@medcenter.gr', phone: '2101234561', titleEl: 'Νευρολόγος – Κεφαλαλγίες', titleEn: 'Neurologist – Headaches',
      bioEl: 'Ημικρανίες, χρόνιες κεφαλαλγίες και διαταραχές ύπνου.', bioEn: 'Migraines, chronic headaches and sleep disorders.',
      years: 17, office: 'G-701', languages: 'Ελληνικά, English', fee: 65, slot: 30, schedule: 'morningsWeekdays' },
    { first: 'Ιφιγένεια', last: 'Χατζή', email: 'i.chatzi@medcenter.gr', phone: '2101234562', titleEl: 'Νευρολόγος – Επιληψία', titleEn: 'Neurologist – Epilepsy',
      bioEl: 'Διάγνωση και θεραπεία επιληψίας, ηλεκτροεγκεφαλογράφημα (ΗΕΓ).', bioEn: 'Epilepsy diagnosis and treatment, EEG.',
      years: 10, office: 'G-702', languages: 'Ελληνικά, English, Deutsch', fee: 70, slot: 45, schedule: 'tueThuSat' },
    { first: 'Λεωνίδας', last: 'Ραφαηλίδης', email: 'l.rafailidis@medcenter.gr', phone: '2101234563', titleEl: 'Νευρολόγος – Νευροεκφυλιστικά Νοσήματα', titleEn: 'Neurologist – Neurodegenerative Diseases',
      bioEl: 'Νόσος Πάρκινσον, άνοια και σκλήρυνση κατά πλάκας.', bioEn: "Parkinson's disease, dementia and multiple sclerosis.",
      years: 29, office: 'G-703', languages: 'Ελληνικά, English', fee: 90, slot: 60, schedule: 'monWedFri' },
  ],
  ent: [
    { first: 'Ανδρέας', last: 'Πετρίδης', email: 'a.petridis@medcenter.gr', phone: '2101234571', titleEl: 'Ωτορινολαρυγγολόγος', titleEn: 'ENT Specialist',
      bioEl: 'Ιγμορίτιδα, ρινοπλαστική λειτουργικού τύπου και ροχαλητό.', bioEn: 'Sinusitis, functional rhinoplasty and snoring.',
      years: 14, office: 'H-801', languages: 'Ελληνικά, English', fee: 55, slot: 20, schedule: 'afternoonsWeekdays' },
    { first: 'Δέσποινα', last: 'Καλογεράκη', email: 'd.kalogeraki@medcenter.gr', phone: '2101234572', titleEl: 'ΩΡΛ – Ακοολογία', titleEn: 'ENT – Audiology',
      bioEl: 'Ακοομετρικός έλεγχος, εμβοές και διαταραχές ισορροπίας (ίλιγγος).', bioEn: 'Hearing tests, tinnitus and balance disorders (vertigo).',
      years: 9, office: 'H-802', languages: 'Ελληνικά, English, Español', fee: 50, slot: 30, schedule: 'fullWeek' },
    { first: 'Φώτιος', last: 'Μαργαρίτης', email: 'f.margaritis@medcenter.gr', phone: '2101234573', titleEl: 'Παιδο-ΩΡΛ', titleEn: 'Pediatric ENT',
      bioEl: 'Αμυγδαλές, αδενοειδείς εκβλαστήσεις και ωτίτιδες στα παιδιά.', bioEn: 'Tonsils, adenoids and ear infections in children.',
      years: 12, office: 'H-803', languages: 'Ελληνικά, English', fee: 55, slot: 30, schedule: 'split' },
  ],
};

const patientsSeed = [
  { first: 'Ραλλού', last: 'Ευαγγέλου', email: 'patient@demo.gr', phone: '6971111111', birth: '1992-05-14', amka: '14059201234', account: true,
    history: [
      ['allergy', 'Αλλεργία στην πενικιλίνη', 'Εξάνθημα και κνησμός μετά από λήψη αμοξυκιλλίνης (2015).', '2015-03-02'],
      ['condition', 'Υποθυρεοειδισμός', 'Σε αγωγή με λεβοθυροξίνη 75mcg.', '2019-09-20'],
      ['medication', 'Levothyroxine 75mcg', 'Μία φορά ημερησίως, πρωί, νηστεία.', '2019-09-20'],
    ] },
  { first: 'Γιάννης', last: 'Μακρής', email: 'giannis.makris@demo.gr', phone: '6972222222', birth: '1968-11-02', amka: '02116801234', account: true,
    history: [
      ['condition', 'Αρτηριακή υπέρταση', 'Διάγνωση 2018, ρυθμισμένη.', '2018-04-11'],
      ['surgery', 'Αρθροσκόπηση δεξιού γόνατος', 'Μηνισκεκτομή έσω μηνίσκου.', '2021-06-30'],
      ['medication', 'Amlodipine 5mg', '1x1 ημερησίως.', '2018-04-11'],
    ] },
  { first: 'Ελένη', last: 'Τζαννετάκη', email: 'eleni.t@demo.gr', phone: '6973333333', birth: '2015-02-21', amka: '21021501234', account: true,
    history: [['condition', 'Παιδικό άσθμα', 'Ήπιο, εποχικό. Χρήση εισπνεόμενου κατά τις κρίσεις.', '2020-10-05']] },
  { first: 'Στέλιος', last: 'Παπαναστασίου', email: null, phone: '6974444444', birth: '1955-07-09', amka: '09075501234', account: false,
    history: [['condition', 'Σακχαρώδης διαβήτης τύπου 2', 'HbA1c 6.9% (τελευταία μέτρηση).', '2017-01-15']] },
  { first: 'Άννα', last: 'Κυριακίδου', email: null, phone: '6975555555', birth: '1988-12-30', amka: null, account: false, history: [] },
] as const;

async function main() {
  console.log('Seeding demo data…');
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  for (const s of specialties) {
    await execute('INSERT INTO specialties (slug, name_el, name_en, description_el, description_en, icon) VALUES (?, ?, ?, ?, ?, ?)', [s.slug, s.el, s.en, s.dEl, s.dEn, s.icon]);
  }
  const [specRows] = await pool.query<import('mysql2').RowDataPacket[]>('SELECT id, slug FROM specialties');
  const specId = new Map(specRows.map((r) => [r.slug as string, r.id as number]));

  // Reception desk account
  await execute(`INSERT INTO users (role, email, password_hash, first_name, last_name, phone) VALUES ('secretary', 'reception@medcenter.gr', ?, 'Ζωή', 'Αλεξίου', '2101234500')`, [hash]);

  const doctorIds: number[] = [];
  for (const [slug, docs] of Object.entries(doctorsBySpecialty)) {
    for (const d of docs) {
      const u = await execute(`INSERT INTO users (role, email, password_hash, first_name, last_name, phone) VALUES ('doctor', ?, ?, ?, ?, ?)`, [d.email, hash, d.first, d.last, d.phone]);
      await execute(
        `INSERT INTO doctors (user_id, specialty_id, title_el, title_en, bio_el, bio_en, years_experience, office, languages, consultation_fee, slot_minutes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [u.insertId, specId.get(slug)!, d.titleEl, d.titleEn, d.bioEl, d.bioEn, d.years, d.office, d.languages, d.fee, d.slot],
      );
      for (const [weekday, start, end] of SCHEDULES[d.schedule]) {
        await execute('INSERT INTO doctor_schedules (doctor_id, weekday, start_time, end_time) VALUES (?, ?, ?, ?)', [u.insertId, weekday, start, end]);
      }
      doctorIds.push(u.insertId);
    }
  }

  const patientIds: number[] = [];
  for (const p of patientsSeed) {
    let userId: number | null = null;
    if (p.account) {
      const u = await execute(`INSERT INTO users (role, email, password_hash, first_name, last_name, phone) VALUES ('patient', ?, ?, ?, ?, ?)`, [p.email, hash, p.first, p.last, p.phone]);
      userId = u.insertId;
    }
    const r = await execute('INSERT INTO patients (user_id, first_name, last_name, phone, email, birth_date, amka) VALUES (?, ?, ?, ?, ?, ?, ?)', [userId, p.first, p.last, p.phone, p.email, p.birth, p.amka]);
    patientIds.push(r.insertId);
    for (const [type, title, details, date] of p.history) {
      await execute(
        `INSERT INTO medical_history (patient_id, doctor_id, source, entry_type, title, details, recorded_at) VALUES (?, ?, 'doctor', ?, ?, ?, ?)`,
        [r.insertId, doctorIds[0], type, title, details, date],
      );
    }
  }

  // Entries the patients filled in themselves through the health questionnaire
  const selfReported: [number, string, string, string | null][] = [
    [patientIds[0], 'allergy', 'Αλλεργία στη γύρη', 'Εποχική αλλεργική ρινίτιδα την άνοιξη.'],
    [patientIds[1], 'note', 'Καπνιστής', 'Περίπου 10 τσιγάρα την ημέρα εδώ και 20 χρόνια.'],
    [patientIds[1], 'note', 'Οικογενειακό ιστορικό', 'Ο πατέρας είχε έμφραγμα στα 60.'],
  ];
  for (const [patientId, type, title, details] of selfReported) {
    await execute(
      `INSERT INTO medical_history (patient_id, doctor_id, source, entry_type, title, details, recorded_at) VALUES (?, NULL, 'patient', ?, ?, ?, ?)`,
      [patientId, type, title, details, addDays(clinicNow().date, -30)],
    );
  }

  // A few appointments so dashboards aren't empty. Pick valid slots from each doctor's schedule.
  const today = clinicNow().date;
  const firstDoctorOfCardiology = doctorIds[0];
  const plan: { doctor: number; patient: number; dayOffset: number; status: string; source: string; reason: string }[] = [
    { doctor: firstDoctorOfCardiology, patient: patientIds[0], dayOffset: -20, status: 'completed', source: 'online', reason: 'Ετήσιος καρδιολογικός έλεγχος' },
    { doctor: firstDoctorOfCardiology, patient: patientIds[1], dayOffset: 1, status: 'booked', source: 'online', reason: 'Έλεγχος πίεσης' },
    { doctor: firstDoctorOfCardiology, patient: patientIds[3], dayOffset: 1, status: 'booked', source: 'reception', reason: 'Πόνος στο στήθος κατά την κόπωση' },
    { doctor: firstDoctorOfCardiology, patient: patientIds[0], dayOffset: 3, status: 'booked', source: 'online', reason: 'Επανέλεγχος' },
    { doctor: doctorIds[6], patient: patientIds[2], dayOffset: 2, status: 'booked', source: 'online', reason: 'Βήχας εδώ και μία εβδομάδα' },
    { doctor: doctorIds[9], patient: patientIds[1], dayOffset: 4, status: 'booked', source: 'reception', reason: 'Πόνος στο γόνατο' },
    { doctor: doctorIds[3], patient: patientIds[4], dayOffset: 2, status: 'booked', source: 'reception', reason: 'Έλεγχος σπίλων' },
  ];
  const usedSlot = new Map<number, number>(); // doctor -> how many slots already used per day (simple spread)
  for (const a of plan) {
    // find the first working day on/after offset for this doctor
    const [blocks] = await pool.query<import('mysql2').RowDataPacket[]>('SELECT weekday, start_time FROM doctor_schedules WHERE doctor_id = ? ORDER BY start_time', [a.doctor]);
    const [[doc]] = await pool.query<import('mysql2').RowDataPacket[]>('SELECT slot_minutes FROM doctors WHERE user_id = ?', [a.doctor]);
    let date = addDays(today, a.dayOffset);
    for (let i = 0; i < 14 && !blocks.some((b) => b.weekday === isoWeekday(date)); i++) date = addDays(date, 1);
    const block = blocks.find((b) => b.weekday === isoWeekday(date))!;
    const n = usedSlot.get(a.doctor) ?? 0;
    usedSlot.set(a.doctor, n + 1);
    const [h, m] = String(block.start_time).split(':').map(Number);
    const startMin = h * 60 + m + n * 2 * doc.slot_minutes;
    const fmt = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`;
    await execute(
      'INSERT INTO appointments (doctor_id, patient_id, starts_at, ends_at, status, source, reason) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [a.doctor, a.patient, `${date} ${fmt(startMin)}`, `${date} ${fmt(startMin + doc.slot_minutes)}`, a.status, a.source, a.reason],
    );
  }

  // One upcoming day off, to show how time-off appears in the calendar
  await execute('INSERT INTO doctor_time_off (doctor_id, off_date, reason) VALUES (?, ?, ?)', [doctorIds[1], addDays(today, 7), 'Ιατρικό συνέδριο']);

  console.log(`✔ Seeded ${specialties.length} specialties, ${doctorIds.length} doctors, ${patientIds.length} patients`);
  console.log(`  Demo password for every account: ${DEMO_PASSWORD}`);
  console.log('  patient@demo.gr · g.papadopoulos@medcenter.gr · reception@medcenter.gr');
  await pool.end();
}

main().catch(async (err) => {
  console.error('✖ Seed failed:', err);
  await pool.end();
  process.exit(1);
});
