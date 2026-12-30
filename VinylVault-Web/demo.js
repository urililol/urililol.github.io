/* Vinyl Vault Web - Modo Demo (base de datos interactiva en memoria, sin cuenta ni guardado permanente) */

function buildDemoDatabase() {
  const daysAgoIso = (days, hh = 19, mm = 30) => {
    const d = new Date(Date.now() - days * 86400000);
    d.setHours(hh, mm, 0, 0);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  };
  const daysAgoYmd = (days) => daysAgoIso(days).slice(0, 10);

  const vinyls = [
    {
      id: 1, title: 'The Dark Side of the Moon', artist: 'Pink Floyd', year: 1973, release_date: '1973-03-01',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 43, cond: 'NM', status: 0,
      is_sealed: 0, purchase_price: 34.90, current_price: 48.50, desired_price: 0, purchase_date: daysAgoYmd(140), receive_date: daysAgoYmd(137),
      seller: 'Discos Paradiso', label: 'Harvest / EMI', catalog_number: 'SHVL 804',
      custom_details: '50th Anniversary 180g Remaster · Gatefold + Posters',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/0b/5b/66/0b5b6697-9d7e-86aa-1971-7a370d6b1d34/859744553750_cover.jpg/600x600bb.jpg',
      notes: 'Prensaje impecable, dinámica espectacular en The Great Gig in the Sky.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 2, title: 'Rumours', artist: 'Fleetwood Mac', year: 1977, release_date: '1977-02-04',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 40, cond: 'NM', status: 0,
      is_sealed: 0, purchase_price: 29.50, current_price: 42.00, desired_price: 0, purchase_date: daysAgoYmd(125), receive_date: daysAgoYmd(123),
      seller: 'Fnac', label: 'Warner Bros.', catalog_number: 'BSK 3010',
      custom_details: 'Audiophile 180g Cut by Kevin Gray',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/4d/13/ba/4d13bac3-d3d5-7581-2c74-034219eadf2b/081227970949.jpg/600x600bb.jpg',
      notes: 'Uno de los discos que mejor suenan en giradiscos.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 3, title: 'Random Access Memories', artist: 'Daft Punk', year: 2013, release_date: '2013-05-17',
      format: '2xLP', speed: '33 RPM', discs_count: 2, duration_minutes: 74, cond: 'M', status: 0,
      is_sealed: 0, purchase_price: 44.00, current_price: 59.00, desired_price: 0, purchase_date: daysAgoYmd(110), receive_date: daysAgoYmd(108),
      seller: 'Amazon', label: 'Columbia', catalog_number: '88883716861',
      custom_details: '180g 2xLP Gatefold · Masterizado por Bob Ludwig',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/e8/43/5f/e8435ffa-b6b9-b171-40ab-4ff3959ab661/886443919266.jpg/600x600bb.jpg',
      notes: 'Referencia absoluta para probar aguja y altavoces.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 4, title: 'Abbey Road', artist: 'The Beatles', year: 1969, release_date: '1969-09-26',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 47, cond: 'VG+', status: 0,
      is_sealed: 0, purchase_price: 32.00, current_price: 44.00, desired_price: 0, purchase_date: daysAgoYmd(98), receive_date: daysAgoYmd(95),
      seller: 'Discos Revolver', label: 'Apple Records', catalog_number: 'PCS 7088',
      custom_details: '2019 Giles Martin Stereo Mix · 180g',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/48/53/43/485343e3-dd6a-0034-faec-f4b6403f8108/13UMGIM63890.rgb.jpg/600x600bb.jpg',
      notes: 'El medley de la cara B es historia pura.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 5, title: 'Thriller', artist: 'Michael Jackson', year: 1982, release_date: '1982-11-30',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 42, cond: 'VG+', status: 0,
      is_sealed: 0, purchase_price: 28.00, current_price: 39.50, desired_price: 0, purchase_date: daysAgoYmd(85), receive_date: daysAgoYmd(82),
      seller: 'Marilians', label: 'Epic', catalog_number: 'EPC 85930',
      custom_details: 'Edición Gatefold 180g',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/32/4f/fd/324ffda2-9e51-8f6a-0c2d-c6fd2b41ac55/074643811224.jpg/600x600bb.jpg',
      notes: 'Producción de Quincy Jones insuperable.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 6, title: 'Nevermind', artist: 'Nirvana', year: 1991, release_date: '1991-09-24',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 49, cond: 'NM', status: 0,
      is_sealed: 0, purchase_price: 31.00, current_price: 41.00, desired_price: 0, purchase_date: daysAgoYmd(72), receive_date: daysAgoYmd(70),
      seller: 'Discos Paradiso', label: 'DGC / Geffen', catalog_number: 'DGC-24425',
      custom_details: '30th Anniversary · Pallas Pressing 180g',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/19/7a/58/197a5870-618b-446f-a193-ca4a84502adc/190295781163.jpg/600x600bb.jpg',
      notes: 'Prensaje alemán Pallas, muy silencioso.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 7, title: 'AM', artist: 'Arctic Monkeys', year: 2013, release_date: '2013-09-09',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 42, cond: 'NM', status: 0,
      is_sealed: 0, purchase_price: 26.90, current_price: 33.00, desired_price: 0, purchase_date: daysAgoYmd(60), receive_date: daysAgoYmd(58),
      seller: 'Fnac', label: 'Domino', catalog_number: 'WIGLP317',
      custom_details: 'Heavyweight 180g + Insert',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/69/9c/b5/699cb5d6-115c-ff73-9d26-e57ea4350d72/887828031795.png/600x600bb.jpg',
      notes: '', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 8, title: 'OK Computer', artist: 'Radiohead', year: 1997, release_date: '1997-05-21',
      format: '2xLP', speed: '33 RPM', discs_count: 2, duration_minutes: 53, cond: 'NM', status: 0,
      is_sealed: 0, purchase_price: 38.50, current_price: 49.00, desired_price: 0, purchase_date: daysAgoYmd(48), receive_date: daysAgoYmd(45),
      seller: 'Discos Revolver', label: 'XL Recordings', catalog_number: 'XLLP781',
      custom_details: 'OKNOTOK 180g 2xLP',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/07/60/ba/0760ba0f-148c-b18f-d0ff-169ee96f3af5/634904078164.png/600x600bb.jpg',
      notes: 'Obra maestra de los 90.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 9, title: 'Currents', artist: 'Tame Impala', year: 2015, release_date: '2015-07-17',
      format: '2xLP', speed: '33 RPM', discs_count: 2, duration_minutes: 51, cond: 'M', status: 0,
      is_sealed: 1, purchase_price: 36.00, current_price: 47.00, desired_price: 0, purchase_date: daysAgoYmd(34), receive_date: daysAgoYmd(31),
      seller: 'Marilians', label: 'Fiction / Interscope', catalog_number: '4730677',
      custom_details: '2xLP Gatefold · Edición Sellada',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/64/48/5c/64485cc9-968c-68cc-764e-9a7c71733def/00602567155454.rgb.jpg/600x600bb.jpg',
      notes: 'Pendiente de desprecintar este fin de semana.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 10, title: 'good kid, m.A.A.d city', artist: 'Kendrick Lamar', year: 2012, release_date: '2012-10-22',
      format: '2xLP', speed: '33 RPM', discs_count: 2, duration_minutes: 68, cond: 'NM', status: 0,
      is_sealed: 0, purchase_price: 34.00, current_price: 45.00, desired_price: 0, purchase_date: daysAgoYmd(22), receive_date: daysAgoYmd(20),
      seller: 'Amazon', label: 'Top Dawg / Aftermath', catalog_number: 'B0017534-01',
      custom_details: 'Deluxe 2xLP Translucent Vinyl',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/36/86/ec/3686ec99-dec4-0a01-8b74-2d8a9a0263a7/12UMGIM52988.rgb.jpg/600x600bb.jpg',
      notes: '', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 11, title: 'Kind of Blue', artist: 'Miles Davis', year: 1959, release_date: '1959-08-17',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 46, cond: 'NM', status: 0,
      is_sealed: 0, purchase_price: 35.00, current_price: 54.00, desired_price: 0, purchase_date: daysAgoYmd(14), receive_date: daysAgoYmd(11),
      seller: 'Discos Paradiso', label: 'Columbia / Legacy', catalog_number: 'CS 8163',
      custom_details: 'All-Analog Mono Reissue · QRP 180g',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music/7f/9f/d6/mzi.vtnaewef.jpg/600x600bb.jpg',
      notes: 'Imprescindible para tardes tranquilas.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 12, title: 'A Night at the Opera', artist: 'Queen', year: 1975, release_date: '1975-11-21',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 43, cond: 'M', status: 1,
      is_sealed: 1, purchase_price: 31.50, current_price: 36.00, desired_price: 0, purchase_date: daysAgoYmd(3), receive_date: '',
      seller: 'Tienda Oficial Queen', label: 'EMI / Virgin', catalog_number: 'EMTC 103',
      custom_details: 'Half-Speed Master 180g · En camino',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/dd/86/92/dd86925d-484d-8ee7-3985-ef3264214269/602527644264.jpg/600x600bb.jpg',
      notes: 'Pedido realizado, llega la semana que viene.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 13, title: 'Blonde', artist: 'Frank Ocean', year: 2016, release_date: '2016-08-20',
      format: '2xLP', speed: '33 RPM', discs_count: 2, duration_minutes: 60, cond: 'M', status: 4,
      is_sealed: 1, purchase_price: 0, current_price: 165.00, desired_price: 110.00, purchase_date: '', receive_date: '', wishlist_date: daysAgoYmd(90),
      seller: 'Blonded.co', label: 'Boys Don\'t Cry', catalog_number: 'BLOND-001',
      custom_details: 'Edición oficial Blonded Repress 2xLP',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/a2/5b/fb/a25bfb51-6377-a2c4-debf-9f1bcfee1151/00602527815084.rgb.jpg/600x600bb.jpg',
      notes: 'Grial absoluto de la wishlist.', wishlist_priority: 4, is_available: 0, is_fictional: 0
    },
    {
      id: 14, title: 'The Rise and Fall of Ziggy Stardust', artist: 'David Bowie', year: 1972, release_date: '1972-06-16',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 38, cond: 'NM', status: 4,
      is_sealed: 0, purchase_price: 0, current_price: 34.00, desired_price: 28.00, purchase_date: '', receive_date: '', wishlist_date: daysAgoYmd(45),
      seller: 'Discos Paradiso', label: 'Parlophone', catalog_number: 'DBZIGGY50',
      custom_details: '50th Anniversary Half-Speed Master',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/5f/fa/56/5ffa56c2-ea1f-7a17-6bad-192ff9b6476d/825646124206.jpg/600x600bb.jpg',
      notes: '', wishlist_priority: 3, is_available: 1, is_fictional: 0
    },
    {
      id: 15, title: 'Back to Black', artist: 'Amy Winehouse', year: 2006, release_date: '2006-10-27',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 35, cond: 'NM', status: 4,
      is_sealed: 0, purchase_price: 0, current_price: 29.00, desired_price: 24.00, purchase_date: '', receive_date: '', wishlist_date: daysAgoYmd(18),
      seller: 'Fnac', label: 'Island Records', catalog_number: '1713041',
      custom_details: 'Half-Speed Master Abbey Road',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/cf/3f/09/cf3f0994-980d-d8ed-088d-ae89af256b73/15UMGIM24224.rgb.jpg/600x600bb.jpg',
      notes: '', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 16, title: 'Wish You Were Here', artist: 'Pink Floyd', year: 1975, release_date: '1975-09-12',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 44, cond: 'NM', status: 0,
      is_sealed: 0, purchase_price: 33.00, current_price: 46.00, desired_price: 0, purchase_date: daysAgoYmd(66), receive_date: daysAgoYmd(63),
      seller: 'Discos Paradiso', label: 'Harvest / Pink Floyd Records', catalog_number: 'PFRLP9',
      custom_details: '180g Remaster · Bernie Grundman Cut',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/aa/e0/ab/aae0ab6a-d906-a189-81bf-70b56aa43f7a/886445635843.jpg/600x600bb.jpg',
      notes: 'Shine On You Crazy Diamond en vinilo es otra liga.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 17, title: 'Animals', artist: 'Pink Floyd', year: 1977, release_date: '1977-01-23',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 42, cond: 'NM', status: 0,
      is_sealed: 0, purchase_price: 31.00, current_price: 41.50, desired_price: 0, purchase_date: daysAgoYmd(42), receive_date: daysAgoYmd(39),
      seller: 'Discos Revolver', label: 'Pink Floyd Records', catalog_number: 'PFRLP10',
      custom_details: '2018 Remix 180g Gatefold',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/18/a8/b7/18a8b7ed-365d-ef37-d724-88ce764c3ee7/886445635911.jpg/600x600bb.jpg',
      notes: 'El remix de 2018 le da una claridad brutal al bajo.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 18, title: 'Discovery', artist: 'Daft Punk', year: 2001, release_date: '2001-03-12',
      format: '2xLP', speed: '33 RPM', discs_count: 2, duration_minutes: 61, cond: 'NM', status: 0,
      is_sealed: 0, purchase_price: 35.00, current_price: 48.00, desired_price: 0, purchase_date: daysAgoYmd(54), receive_date: daysAgoYmd(52),
      seller: 'Fnac', label: 'Virgin / Parlophone', catalog_number: '724384960612',
      custom_details: '2xLP Gatefold 180g Reissue',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/fd/4a/77/fd4a77db-0ebc-d043-41a2-f32fa1bb0fb4/dj.qrikkdwj.jpg/600x600bb.jpg',
      notes: 'One More Time + Aerodynamic + Digital Love.', wishlist_priority: 2, is_available: 1, is_fictional: 0
    },
    {
      id: 19, title: 'Sgt. Pepper\'s Lonely Hearts Club Band', artist: 'The Beatles', year: 1967, release_date: '1967-05-26',
      format: '12" LP', speed: '33 RPM', discs_count: 1, duration_minutes: 40, cond: 'VG+', status: 0,
      is_sealed: 0, purchase_price: 33.50, current_price: 45.00, desired_price: 0, purchase_date: daysAgoYmd(29), receive_date: daysAgoYmd(26),
      seller: 'Marilians', label: 'Parlophone / Apple', catalog_number: 'PCS 7027',
      custom_details: '50th Anniversary Stereo Remix · 180g',
      cover_image: 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/6f/79/8d/6f798d84-7475-8525-fc91-f7b51b2b5a9b/00602567725428.rgb.jpg/600x600bb.jpg',
      notes: '', wishlist_priority: 2, is_available: 1, is_fictional: 0
    }
  ];

  const turntables = [
    {
      id: 1, brand: 'Technics', model: 'SL-1200MK7', device_type: 0, device_category: 'Tocadiscos',
      device_custom_type: '', drive_type: 'Tracción directa', purchase_price: 949.00,
      purchase_date: daysAgoYmd(240), base_hours: 42.5, is_primary: 1, status: 0, track_hours: 1,
      stylus_name: 'Ortofon 2M Blue', stylus_mount: 'Ortofon 2M (1/2")', stylus_type: 'Nude Elliptical',
      stylus_cost: 199.00, stylus_max_hours: 1000, stylus_installed_at: daysAgoYmd(90),
      sale_price: 0, sale_date: '', notes: 'Plato principal del estudio.'
    },
    {
      id: 2, brand: 'Marantz', model: 'PM6007', device_type: 1, device_category: 'Amplificador',
      device_custom_type: '', drive_type: '', purchase_price: 549.00,
      purchase_date: daysAgoYmd(220), base_hours: 42.5, is_primary: 0, status: 0, track_hours: 1,
      stylus_name: '', stylus_mount: '', stylus_type: '', stylus_cost: 0, stylus_max_hours: 0,
      stylus_installed_at: '', sale_price: 0, sale_date: '', notes: 'Previo de phono MM integrado.'
    }
  ];

  const stylus_history = [
    {
      id: 1, turntable_id: 1, stylus_name: 'Ortofon 2M Red', stylus_type: 'Elliptical',
      installed_at: daysAgoYmd(240), retired_at: daysAgoYmd(90), hours_used: 42.5, cost: 99.00,
      notes: 'Upgrade a 2M Blue para mayor detalle en agudos.'
    }
  ];

  const plays = [
    { id: 1,  vinyl_id: 1,  played_at: daysAgoIso(55, 20, 15), turntable_id: 1, notes: '' },
    { id: 2,  vinyl_id: 3,  played_at: daysAgoIso(51, 18, 40), turntable_id: 1, notes: '' },
    { id: 3,  vinyl_id: 2,  played_at: daysAgoIso(47, 21, 10), turntable_id: 1, notes: '' },
    { id: 4,  vinyl_id: 4,  played_at: daysAgoIso(44, 17, 25), turntable_id: 1, notes: '' },
    { id: 5,  vinyl_id: 1,  played_at: daysAgoIso(40, 22,  0), turntable_id: 1, notes: '' },
    { id: 6,  vinyl_id: 5,  played_at: daysAgoIso(36, 19, 30), turntable_id: 1, notes: '' },
    { id: 7,  vinyl_id: 6,  played_at: daysAgoIso(32, 18, 10), turntable_id: 1, notes: '' },
    { id: 8,  vinyl_id: 3,  played_at: daysAgoIso(28, 21, 45), turntable_id: 1, notes: '' },
    { id: 9,  vinyl_id: 7,  played_at: daysAgoIso(25, 20,  5), turntable_id: 1, notes: '' },
    { id: 10, vinyl_id: 8,  played_at: daysAgoIso(21, 22, 20), turntable_id: 1, notes: '' },
    { id: 11, vinyl_id: 2,  played_at: daysAgoIso(18, 19,  0), turntable_id: 1, notes: '' },
    { id: 12, vinyl_id: 1,  played_at: daysAgoIso(14, 21, 15), turntable_id: 1, notes: '' },
    { id: 13, vinyl_id: 3,  played_at: daysAgoIso(11, 18, 50), turntable_id: 1, notes: '' },
    { id: 14, vinyl_id: 4,  played_at: daysAgoIso(8,  20, 30), turntable_id: 1, notes: '' },
    { id: 15, vinyl_id: 11, played_at: daysAgoIso(5,  22, 10), turntable_id: 1, notes: '' },
    { id: 16, vinyl_id: 3,  played_at: daysAgoIso(3,  19, 40), turntable_id: 1, notes: '' },
    { id: 17, vinyl_id: 1,  played_at: daysAgoIso(1,  21,  0), turntable_id: 1, notes: '' },
    { id: 18, vinyl_id: 16, played_at: daysAgoIso(30, 20, 10), turntable_id: 1, notes: '' },
    { id: 19, vinyl_id: 16, played_at: daysAgoIso(12, 21, 30), turntable_id: 1, notes: '' },
    { id: 20, vinyl_id: 17, played_at: daysAgoIso(19, 18, 45), turntable_id: 1, notes: '' },
    { id: 21, vinyl_id: 18, played_at: daysAgoIso(16, 22,  0), turntable_id: 1, notes: '' },
    { id: 22, vinyl_id: 18, played_at: daysAgoIso(4,  19, 15), turntable_id: 1, notes: '' },
    { id: 23, vinyl_id: 19, played_at: daysAgoIso(9,  17, 50), turntable_id: 1, notes: '' }
  ];

  const play_devices = plays.map(p => ({ play_id: p.id, device_id: 2 }));

  const price_history = [
    { id: 1, vinyl_id: 1, recorded_at: daysAgoYmd(140), price: 34.90 },
    { id: 2, vinyl_id: 1, recorded_at: daysAgoYmd(70),  price: 42.00 },
    { id: 3, vinyl_id: 1, recorded_at: daysAgoYmd(10),  price: 48.50 },
    { id: 4, vinyl_id: 3, recorded_at: daysAgoYmd(110), price: 44.00 },
    { id: 5, vinyl_id: 3, recorded_at: daysAgoYmd(45),  price: 52.00 },
    { id: 6, vinyl_id: 3, recorded_at: daysAgoYmd(5),   price: 59.00 },
    { id: 7, vinyl_id: 13, recorded_at: daysAgoYmd(90), price: 145.00 },
    { id: 8, vinyl_id: 13, recorded_at: daysAgoYmd(30), price: 158.00 },
    { id: 9, vinyl_id: 13, recorded_at: daysAgoYmd(2),  price: 165.00 }
  ];

  const tag_categories = [
    { id: 1, name: 'Género' },
    { id: 2, name: 'Edición' }
  ];
  const tag_values = [
    { id: 1, category_id: 1, value: 'Rock Clásico' },
    { id: 2, category_id: 1, value: 'Electrónica' },
    { id: 3, category_id: 1, value: 'Pop / Soul' },
    { id: 4, category_id: 1, value: 'Jazz' },
    { id: 5, category_id: 1, value: 'Hip-Hop' },
    { id: 6, category_id: 2, value: '180g Audiophile' },
    { id: 7, category_id: 2, value: 'Gatefold' }
  ];
  const vinyl_tag_links = [
    { vinyl_id: 1, value_id: 1 }, { vinyl_id: 1, value_id: 6 }, { vinyl_id: 1, value_id: 7 },
    { vinyl_id: 2, value_id: 1 }, { vinyl_id: 2, value_id: 6 },
    { vinyl_id: 3, value_id: 2 }, { vinyl_id: 3, value_id: 6 }, { vinyl_id: 3, value_id: 7 },
    { vinyl_id: 4, value_id: 1 }, { vinyl_id: 5, value_id: 3 },
    { vinyl_id: 6, value_id: 1 }, { vinyl_id: 7, value_id: 1 },
    { vinyl_id: 8, value_id: 1 }, { vinyl_id: 9, value_id: 2 },
    { vinyl_id: 10, value_id: 5 }, { vinyl_id: 11, value_id: 4 }, { vinyl_id: 11, value_id: 6 },
    { vinyl_id: 12, value_id: 1 }
  ];
  const custom_tags = [
    { id: 1, name: 'Vinilo de Color', tag_type: 0 },
    { id: 2, name: 'Gramaje (g)', tag_type: 1 }
  ];
  const vinyl_custom_tags = [
    { vinyl_id: 1, tag_id: 2, tag_value: '180' },
    { vinyl_id: 3, tag_id: 2, tag_value: '180' },
    { vinyl_id: 10, tag_id: 1, tag_value: 'Translúcido' }
  ];

  const storage_units = [
    { id: 1, name: 'Pared Salón', unit_type: 0, cols: 4, rows: 3, sort_order: 0 },
    { id: 2, name: 'Armario Estudio', unit_type: 1, cols: 1, rows: 1, sort_order: 1 }
  ];
  const storage_shelves = [
    { id: 1, unit_id: 2, name: 'Balda Superior', sort_order: 0 },
    { id: 2, unit_id: 2, name: 'Clásicos Jazz & Rock', sort_order: 1 }
  ];
  const storage_items = [
    { id: 1,  unit_id: 1, shelf_id: 0, position: 0,  vinyl_id: 1 },
    { id: 2,  unit_id: 1, shelf_id: 0, position: 1,  vinyl_id: 2 },
    { id: 3,  unit_id: 1, shelf_id: 0, position: 2,  vinyl_id: 3 },
    { id: 4,  unit_id: 1, shelf_id: 0, position: 3,  vinyl_id: 4 },
    { id: 5,  unit_id: 1, shelf_id: 0, position: 4,  vinyl_id: 5 },
    { id: 6,  unit_id: 1, shelf_id: 0, position: 5,  vinyl_id: 6 },
    { id: 7,  unit_id: 1, shelf_id: 0, position: 6,  vinyl_id: 7 },
    { id: 8,  unit_id: 1, shelf_id: 0, position: 7,  vinyl_id: 8 },
    { id: 9,  unit_id: 1, shelf_id: 0, position: 8,  vinyl_id: 12 }, // Pendiente en expositor
    { id: 10, unit_id: 1, shelf_id: 0, position: 9,  vinyl_id: 9 },
    { id: 11, unit_id: 1, shelf_id: 0, position: 10, vinyl_id: 10 },
    { id: 12, unit_id: 1, shelf_id: 0, position: 11, vinyl_id: 11 },
    { id: 13, unit_id: 2, shelf_id: 1, position: 0,  vinyl_id: 16 },
    { id: 14, unit_id: 2, shelf_id: 1, position: 1,  vinyl_id: 17 },
    { id: 15, unit_id: 2, shelf_id: 1, position: 2,  vinyl_id: 18 },
    { id: 16, unit_id: 2, shelf_id: 2, position: 0,  vinyl_id: 19 }
  ];

  const artist_images = [
    { artist_name: 'Pink Floyd',      image_path: 'https://cdn-images.dzcdn.net/images/artist/0aaad29662a33e33350f999d6b26e517/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Fleetwood Mac',   image_path: 'https://cdn-images.dzcdn.net/images/artist/ef23278cf3a67a3ca8404ddaa38699d4/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Daft Punk',       image_path: 'https://cdn-images.dzcdn.net/images/artist/638e69b9caaf9f9f3f8826febea7b543/500x500-000000-80-0-0.jpg' },
    { artist_name: 'The Beatles',     image_path: 'https://cdn-images.dzcdn.net/images/artist/16925ed8f96eb621ecd56c2c8ba3da6e/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Michael Jackson', image_path: 'https://cdn-images.dzcdn.net/images/artist/97fae13b2b30e4aec2e8c9e0c7839d92/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Nirvana',         image_path: 'https://cdn-images.dzcdn.net/images/artist/3ec5542ff520ee74e2befdaba32ef2ef/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Arctic Monkeys',  image_path: 'https://cdn-images.dzcdn.net/images/artist/6c03e4c7c36800897fd468633286db24/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Radiohead',       image_path: 'https://cdn-images.dzcdn.net/images/artist/0d58cfbc90f2e776608bcdc0c45a4711/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Tame Impala',     image_path: 'https://cdn-images.dzcdn.net/images/artist/879015e713cc6ad6ffaeec154c027505/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Kendrick Lamar',  image_path: 'https://cdn-images.dzcdn.net/images/artist/be0a7c550567f4af0ed202d7235b74d6/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Miles Davis',     image_path: 'https://cdn-images.dzcdn.net/images/artist/8d13c0527064ba50cf0d0873f4f574dc/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Queen',           image_path: 'https://cdn-images.dzcdn.net/images/artist/71eeb9e2eeb375df35a3c0654a5a01ab/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Frank Ocean',     image_path: 'https://cdn-images.dzcdn.net/images/artist/882155c08dc31d6464d6d580083c968c/500x500-000000-80-0-0.jpg' },
    { artist_name: 'David Bowie',     image_path: 'https://cdn-images.dzcdn.net/images/artist/8301a6a09a24f4bb35950c59717defa0/500x500-000000-80-0-0.jpg' },
    { artist_name: 'Amy Winehouse',   image_path: 'https://cdn-images.dzcdn.net/images/artist/0cacb43a576b031eb169cca27171c1f5/500x500-000000-80-0-0.jpg' }
  ];

  const app_settings = [
    { key: 'cfg_smooth_charts', val: '0' },
    { key: 'cfg_default_play_time_mode', val: '0' },
    { key: 'cfg_default_list_mode', val: '0' },
    { key: 'theme_mode', val: 'dark' },
    { key: 'theme_accent', val: '0' }
  ];

  return {
    vinyls, plays, play_devices, turntables, stylus_history, price_history,
    tag_categories, tag_values, vinyl_tag_links, custom_tags, vinyl_custom_tags,
    artist_images, storage_units, storage_shelves, storage_items, app_settings,
    access_requests: [], feedback_reports: []
  };
}

function createDemoSupabaseClient() {
  const db = buildDemoDatabase();
  let nextId = 5000;

  const makeQuery = (table) => {
    if (!db[table]) db[table] = [];
    const q = {
      _op: 'select',
      _filters: [],
      _order: null,
      _payload: null,
      _single: false,
      select() { return q; },
      order(col, opts) { q._order = { col, asc: opts?.ascending !== false }; return q; },
      eq(col, val) { q._filters.push(r => r[col] === val); return q; },
      neq(col, val) { q._filters.push(r => r[col] !== val); return q; },
      ilike(col, val) { const t = String(val || '').toLowerCase(); q._filters.push(r => String(r[col] || '').toLowerCase() === t); return q; },
      insert(rows) { q._op = 'insert'; q._payload = Array.isArray(rows) ? rows : [rows]; return q; },
      upsert(rows) { q._op = 'upsert'; q._payload = Array.isArray(rows) ? rows : [rows]; return q; },
      update(patch) { q._op = 'update'; q._payload = patch; return q; },
      delete() { q._op = 'delete'; return q; },
      single() { q._single = true; return q; },
      _exec() {
        const arr = db[table];
        const match = (r) => q._filters.every(fn => fn(r));
        if (q._op === 'select') {
          let out = arr.filter(match).map(r => ({ ...r }));
          if (q._order) {
            const { col, asc } = q._order;
            out.sort((a, b) => {
              const va = a[col] ?? '', vb = b[col] ?? '';
              const cmp = typeof va === 'number' && typeof vb === 'number' ? (va - vb) : String(va).localeCompare(String(vb));
              return asc ? cmp : -cmp;
            });
          }
          return { data: q._single ? (out[0] || null) : out, error: null };
        }
        if (q._op === 'insert' || q._op === 'upsert') {
          const inserted = [];
          q._payload.forEach(item => {
            const row = { ...item };
            if (table === 'app_settings') {
              const idx = arr.findIndex(x => x.key === row.key);
              if (idx >= 0) arr[idx] = { ...arr[idx], ...row };
              else arr.push(row);
              inserted.push({ ...row });
              return;
            }
            if (table === 'artist_images') {
              const idx = arr.findIndex(x => (x.artist_name || '').toLowerCase() === (row.artist_name || '').toLowerCase());
              if (idx >= 0) arr[idx] = { ...arr[idx], ...row };
              else arr.push(row);
              inserted.push({ ...row });
              return;
            }
            if (q._op === 'upsert' && row.id != null) {
              const idx = arr.findIndex(x => x.id === row.id);
              if (idx >= 0) { arr[idx] = { ...arr[idx], ...row }; inserted.push({ ...arr[idx] }); return; }
            }
            if (row.id == null && !['vinyl_tag_links', 'vinyl_custom_tags', 'play_devices'].includes(table)) {
              row.id = nextId++;
            }
            arr.push(row);
            inserted.push({ ...row });
          });
          return { data: q._single ? (inserted[0] || null) : inserted, error: null };
        }
        if (q._op === 'update') {
          const updated = [];
          arr.forEach((r, i) => {
            if (match(r)) { arr[i] = { ...r, ...q._payload }; updated.push({ ...arr[i] }); }
          });
          return { data: q._single ? (updated[0] || null) : updated, error: null };
        }
        if (q._op === 'delete') {
          db[table] = arr.filter(r => !match(r));
          return { data: null, error: null };
        }
        return { data: null, error: null };
      },
      then(resolve, reject) {
        try { resolve(q._exec()); } catch (e) { if (reject) reject(e); }
      }
    };
    return q;
  };

  const blobMap = {};
  return {
    from: makeQuery,
    storage: {
      from: () => ({
        upload: async (path, file) => {
          blobMap[path] = URL.createObjectURL(file);
          return { data: { path }, error: null };
        },
        createSignedUrl: async (path) => ({ data: { signedUrl: blobMap[path] || path }, error: null }),
        createSignedUrls: async (paths) => ({ data: paths.map(p => ({ path: p, signedUrl: blobMap[p] || p })), error: null })
      })
    },
    auth: {
      signOut: async () => ({ error: null }),
      updateUser: async () => ({ error: { message: 'En Modo Demo no se puede cambiar la contraseña.' } })
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: () => {},
    rpc: async () => ({ data: null, error: null }),
    functions: { invoke: async () => ({ data: null, error: { message: 'No disponible en Modo Demo' } }) }
  };
}
