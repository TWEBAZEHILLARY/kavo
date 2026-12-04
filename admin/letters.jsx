// letters.jsx — Letters: type a letter and print / save it as a PDF on the
// KAVO Grid letterhead. Self-contained module: its own store (pps_letters),
// letterhead settings (pps_letterhead), printable A4 builder and admin view.
// Adds the "Letters" permission to the employee permission list.
(function () {
  const { Icon } = window;
  const T = window.ADMIN_T, F = window.ADMIN_F;
  const { Card, PageHead, Button, IconBtn, Search, Select, Table, Td, Row, Empty, Pill, Field, Input, Textarea,
    Modal, ConfirmStore, ToastStore, useAuth, A_uid } = window;

  // Make "Letters" grantable to staff accounts (Employees › permissions).
  if (Array.isArray(window.A_MODULES) && !window.A_MODULES.includes('Letters')) {
    const i = window.A_MODULES.indexOf('Notifications');
    window.A_MODULES.splice(i >= 0 ? i : window.A_MODULES.length, 0, 'Letters');
  }

  // ── Brand ────────────────────────────────────────────────────────────────
  const NAVY = '#0B1A33', BLUE = '#1457E6', AMBER = '#F5A623', GREY = '#5A6B85', FAINT = '#8A98B0';
  const LOGO = { w: 1610, h: 774, d: 'M496,773C494,772 491,771 489,771C476,767 468,759 463,745C461,740 461,719 463,713C468,695 473,684 483,669C487,663 491,658 491,658C491,658 493,655 495,653C505,640 526,618 540,606C544,602 548,599 548,599C550,597 570,582 575,578C579,576 582,573 582,573C583,572 591,566 602,560C608,557 614,553 615,552C616,551 620,549 623,547C626,546 631,543 635,541C643,536 652,532 672,523C681,518 684,517 694,513C699,511 705,509 706,509C711,507 713,506 716,505C718,504 720,503 722,503C723,502 727,501 730,500C734,499 738,497 740,497C743,496 747,494 752,493C754,492 758,491 759,491C760,491 764,490 766,489C768,488 772,487 773,487C774,487 777,486 780,485C782,485 785,484 788,483C793,482 807,478 814,477C824,475 826,474 828,469C829,467 831,465 831,464C833,461 832,456 830,456C829,455 817,456 812,457C811,457 807,458 804,459C800,460 796,461 794,461C792,461 788,462 786,463C773,466 755,470 748,472C747,472 742,474 738,475C733,476 728,478 726,478C719,480 715,481 711,482C709,483 705,484 703,484C699,485 693,487 688,488C685,488 682,489 680,490C672,492 634,502 626,504C624,504 619,506 615,507C590,514 590,514 583,515C581,516 577,517 575,517C573,518 566,519 558,521C551,523 544,524 542,525C540,525 536,526 534,527C532,527 527,528 525,529C522,530 518,530 516,531C513,532 509,532 507,533C504,533 500,534 497,535C494,536 490,537 488,537C486,537 482,538 478,539C475,540 471,541 469,541C467,542 464,542 462,543C459,543 455,544 453,544C451,545 446,545 442,546C439,547 434,547 432,548C429,548 424,549 420,550C416,551 411,551 408,552C387,556 354,560 324,562C304,564 243,564 233,562C229,561 224,561 222,560C220,560 218,559 217,559C217,558 216,558 215,558C212,558 202,552 198,549C187,539 189,524 203,510C213,499 259,466 264,466C264,466 268,464 273,461C283,455 346,424 347,424C348,424 351,423 354,421C358,419 361,418 362,418C362,418 364,417 367,416C375,412 377,411 386,408C390,406 395,404 396,404C402,401 429,391 433,389C435,389 438,387 440,387C441,387 444,385 446,385C448,384 454,382 459,380C464,378 474,375 481,372C488,370 495,368 496,367C498,367 502,365 506,364C509,363 513,361 514,361C515,360 517,360 518,360C518,360 520,360 521,359C522,359 524,358 526,357C529,356 531,355 532,355C534,355 537,354 539,353C543,352 550,350 562,346C565,345 570,344 572,343C574,342 577,341 578,341C580,340 585,339 591,337C592,337 595,336 597,336C599,335 602,335 604,334C605,333 609,333 610,332C620,329 622,329 625,328C627,328 630,327 632,326C635,325 638,325 640,324C643,324 648,322 652,321C657,320 662,318 664,318C667,317 670,316 672,316C682,314 692,311 699,310C703,309 710,308 719,306C721,305 726,304 728,304C730,304 735,303 738,302C748,300 760,298 772,296C776,295 783,295 786,294C800,292 815,291 838,289C857,288 900,290 902,293C903,294 904,294 905,294C909,294 922,301 927,306C938,317 939,333 928,349C916,367 882,395 847,414C837,420 828,416 828,406C828,398 829,397 854,383C889,362 914,338 914,325C914,312 888,306 839,308C810,309 793,311 758,318C755,318 750,319 746,320C733,322 718,325 706,328C704,328 700,329 697,330C694,331 690,332 688,332C685,333 682,334 680,334C676,335 673,336 663,338C661,339 657,339 655,340C653,340 650,341 648,342C645,343 642,344 640,344C637,345 632,346 625,348C623,349 620,350 618,350C611,352 607,353 603,354C597,356 592,357 588,358C587,358 583,359 581,360C579,361 574,362 572,363C570,364 565,365 562,366C559,367 552,369 546,371C540,373 535,375 534,375C532,376 530,376 528,377C525,378 523,379 522,379C520,380 510,383 498,387C486,391 476,394 474,395C473,395 471,396 469,397C467,398 465,399 464,399C462,399 460,400 458,401C456,402 454,403 452,403C451,403 448,405 444,406C441,407 437,409 434,410C432,411 430,412 429,412C428,412 427,412 426,413C424,414 422,415 406,421C399,424 390,428 386,429C383,431 380,432 379,432C379,432 377,433 375,434C372,435 364,439 356,442C333,453 327,455 311,464C293,473 280,480 270,485C267,487 263,489 262,490C193,530 196,548 273,547C306,547 349,544 384,538C388,537 393,537 397,536C406,535 416,533 422,532C424,532 429,531 433,530C444,528 456,526 465,524C467,524 472,523 475,522C478,521 483,521 485,520C487,519 492,519 495,518C501,517 507,516 514,514C516,513 520,513 522,512C525,511 529,511 532,510C534,509 538,509 540,508C543,508 547,507 549,506C551,505 555,504 558,504C560,504 564,503 566,502C568,501 573,501 575,500C579,499 582,498 592,496C594,495 598,495 600,494C602,493 606,493 608,492C610,491 614,491 616,490C618,490 623,488 628,487C632,486 637,484 640,484C645,483 669,476 678,474C680,473 683,472 685,472C687,472 690,471 692,470C695,469 698,468 700,468C702,468 707,466 712,465C716,464 721,462 723,462C726,461 731,460 738,458C741,457 744,456 755,453C784,445 798,441 804,440C806,440 811,438 814,438C830,434 843,436 849,442C854,447 854,449 854,459C853,471 853,470 860,469C862,469 869,468 874,467C907,464 905,464 908,459C913,450 922,446 928,451C933,455 933,460 927,470C920,481 919,483 926,477C944,460 957,452 968,452C979,452 983,461 978,475C976,481 975,489 977,491C979,492 987,492 992,491C1007,487 1008,487 1015,477C1023,465 1030,462 1037,466C1043,470 1043,475 1037,485C1026,500 1008,527 1008,528C1008,530 1010,529 1022,522C1024,521 1031,517 1037,513C1043,509 1052,504 1056,501C1061,498 1068,492 1078,482C1102,458 1118,448 1135,448C1143,448 1148,450 1151,453C1155,457 1155,457 1166,439C1172,430 1178,421 1180,419C1181,417 1186,410 1191,403C1196,396 1200,389 1201,389C1201,388 1203,386 1204,384C1205,382 1207,380 1207,380C1208,379 1211,374 1215,370C1218,365 1222,360 1222,359C1223,358 1224,356 1225,355C1226,353 1227,352 1228,351C1229,350 1231,348 1232,346C1234,344 1236,341 1237,340C1238,339 1241,336 1243,333C1252,322 1267,324 1267,338C1267,341 1265,346 1260,351C1258,353 1255,356 1254,358C1253,360 1251,362 1250,363C1250,364 1247,367 1244,371C1238,379 1237,380 1232,386C1230,388 1225,395 1221,401C1217,407 1213,412 1213,412C1210,414 1183,458 1174,474C1172,478 1170,482 1169,484C1168,486 1161,502 1159,506C1158,508 1157,510 1157,512C1155,517 1154,527 1155,529C1156,530 1162,530 1165,529C1168,528 1183,522 1190,520C1193,519 1196,517 1198,517C1199,517 1202,516 1204,515C1206,514 1209,513 1210,513C1210,513 1213,512 1215,511C1217,510 1220,509 1222,509C1224,508 1233,505 1236,504C1238,503 1241,503 1244,502C1246,501 1249,500 1251,500C1253,500 1256,499 1258,498C1270,495 1280,492 1290,490C1293,489 1297,488 1299,488C1311,485 1327,482 1336,481C1340,480 1346,479 1348,479C1355,478 1379,475 1398,473C1429,470 1491,469 1509,471C1532,474 1537,476 1541,483C1543,486 1542,489 1538,492C1534,497 1532,497 1529,493C1526,490 1526,490 1517,489C1508,488 1465,488 1441,490C1408,492 1364,497 1340,502C1338,502 1334,503 1332,504C1330,504 1327,504 1325,505C1323,505 1319,506 1316,507C1312,508 1308,509 1306,509C1304,509 1300,510 1298,511C1286,513 1282,514 1272,517C1263,519 1259,520 1257,521C1256,521 1252,522 1250,523C1248,524 1244,525 1243,525C1242,525 1238,526 1236,527C1228,529 1225,530 1222,531C1221,531 1217,533 1214,534C1210,535 1206,537 1204,537C1203,537 1200,539 1198,539C1194,541 1187,543 1182,545C1181,545 1179,546 1177,547C1175,548 1173,549 1172,549C1159,554 1148,553 1141,547C1134,541 1130,527 1133,518C1135,513 1135,510 1134,510C1134,510 1127,517 1118,525C1109,534 1098,544 1093,547C1086,553 1082,555 1070,561C1067,562 1055,562 1053,561C1043,555 1040,540 1047,525C1048,523 1048,521 1046,523C1035,530 1016,542 1010,545C999,549 995,549 989,545C983,539 984,526 993,512C995,509 994,509 985,510C964,513 951,503 955,486C957,478 957,478 951,481C940,489 913,515 899,531C896,535 893,538 893,538C892,539 885,547 882,552C874,561 873,562 867,562C860,562 856,558 856,551C856,547 856,546 866,530C869,525 872,520 872,520C872,519 874,516 877,511C880,507 883,501 885,498C886,495 889,491 890,489C892,484 892,481 889,483C888,483 885,484 882,484C874,485 865,486 848,490C843,491 842,491 839,498C835,506 830,515 828,518C827,520 826,521 826,521C826,522 824,525 822,528C820,531 817,537 814,540C810,548 796,567 795,568C795,568 793,570 792,572C791,574 789,576 789,576C789,576 787,578 786,580C784,582 782,584 782,585C781,586 779,588 778,590C776,592 774,594 774,595C773,596 771,598 770,600C768,602 765,606 763,608C760,611 757,615 755,618C749,624 712,661 702,670C698,674 694,677 693,678C693,678 690,681 687,683C685,685 682,687 681,688C679,689 674,694 668,698C663,702 658,706 657,706C655,708 644,715 641,718C628,726 619,732 618,732C618,732 617,733 615,734C611,737 580,753 572,756C570,757 566,759 564,760C561,761 558,762 558,762C557,762 556,762 555,763C555,763 552,764 550,765C548,766 545,767 544,767C544,767 542,768 540,768C539,769 535,769 533,770C521,773 518,773 508,774C503,774 497,773 496,773ZM524,750C526,750 530,749 532,748C534,748 535,747 536,747C536,746 537,746 538,746C539,746 542,745 553,741C554,740 556,740 557,739C563,737 590,723 596,720C599,718 602,716 603,716C604,716 640,692 645,689C646,688 649,685 653,682C657,679 660,676 661,676C662,675 665,673 667,671C669,669 672,667 672,667C672,667 675,664 679,661C683,658 686,655 686,655C686,655 689,652 693,649C714,629 738,604 752,588C753,586 755,584 755,584C755,584 757,581 759,579C761,577 763,574 763,574C763,574 765,571 767,569C769,567 771,564 772,563C776,558 804,516 804,515C804,514 804,514 805,514C806,514 806,514 806,513C806,512 808,509 810,505C812,502 814,498 814,498C813,497 805,499 786,504C784,505 781,506 779,506C777,507 774,508 772,508C770,509 767,509 766,510C765,510 763,511 762,511C762,511 759,512 757,513C755,514 752,515 750,515C749,515 745,517 741,518C733,520 731,521 727,523C722,525 720,526 708,531C701,533 694,536 691,537C687,539 682,541 673,545C659,551 632,566 626,570C624,571 623,572 623,572C622,572 618,575 613,578C608,581 603,585 601,586C595,589 583,598 581,600C580,600 576,604 571,608C532,638 496,682 486,710C475,743 489,757 524,750ZM1071,539C1084,530 1092,523 1108,507C1133,482 1138,476 1138,472C1138,467 1136,467 1126,471C1109,479 1078,511 1068,532C1063,543 1063,544 1071,539ZM1048,436C1044,433 1044,432 1044,427C1044,408 1068,400 1075,417C1081,432 1060,448 1048,436ZM1362,433C1359,432 1353,432 1348,431C1344,430 1339,429 1338,429C1336,429 1332,428 1330,427C1322,425 1305,419 1300,417C1284,410 1263,398 1257,393L1253,389L1255,385C1257,383 1259,380 1260,379C1286,350 1291,332 1275,316C1260,301 1241,306 1222,331C1215,339 1210,346 1209,346C1208,346 1207,344 1205,341C1203,339 1201,336 1200,335C1200,335 1199,333 1198,332C1198,331 1197,330 1197,330C1196,330 1196,330 1196,329C1196,328 1195,326 1193,324C1190,319 1181,301 1179,295C1178,293 1177,291 1177,290C1177,290 1176,287 1175,285C1174,283 1173,280 1173,280C1172,279 1172,277 1172,276C1172,274 1172,273 1171,273C1171,272 1170,271 1170,269C1169,267 1169,263 1168,260C1162,234 1162,195 1168,172C1169,170 1169,166 1170,164C1170,162 1171,159 1172,158C1172,156 1173,154 1173,154C1173,153 1174,150 1175,148C1176,146 1177,143 1177,143C1178,142 1178,141 1178,140C1178,138 1187,119 1192,110C1194,108 1195,105 1196,104C1196,103 1197,102 1197,102C1198,101 1202,96 1206,90C1237,48 1281,20 1334,7C1338,6 1345,5 1356,3C1365,1 1410,1 1420,3C1434,5 1439,6 1444,8C1449,9 1451,10 1459,12C1477,17 1499,28 1517,40C1533,52 1553,70 1561,81C1563,83 1565,86 1565,86C1565,86 1567,88 1568,90C1569,92 1571,94 1571,94C1574,96 1589,125 1593,135C1595,140 1596,143 1597,144C1598,145 1598,147 1598,148C1598,149 1598,150 1599,150C1600,151 1600,152 1600,153C1600,155 1600,156 1601,156C1601,157 1602,158 1602,160C1603,162 1603,166 1604,168C1611,197 1611,240 1602,269C1602,271 1601,274 1600,276C1599,280 1598,282 1597,286C1597,287 1595,291 1593,296C1581,326 1556,360 1532,380C1529,382 1526,385 1526,385C1526,385 1524,387 1522,388C1520,389 1518,391 1518,391C1515,395 1489,410 1475,416C1445,429 1418,434 1385,434C1375,434 1365,433 1362,433ZM1,425C0,425 0,342 0,221L0,18L56,18L110,18L111,221C111,342 111,424 110,424C109,425 2,426 1,425ZM282,413C275,405 267,397 264,394C262,391 259,388 258,387C257,386 254,383 250,379C247,375 238,366 231,358C224,350 215,341 212,337C208,333 202,327 198,323C194,318 187,311 183,307C179,302 171,294 166,289C161,284 154,276 150,272C147,268 138,259 132,253L120,240L120,204L120,168L170,119C197,93 231,59 246,44L273,18L350,18C414,18 427,18 427,19C427,20 424,24 419,28C413,33 400,45 398,47C398,47 393,52 387,57C381,62 374,69 372,71C369,74 364,78 362,80C359,83 356,85 355,86C354,87 349,91 344,96C339,101 334,105 333,106C332,107 329,109 327,111C325,114 318,120 312,125C305,131 298,138 296,140C293,143 289,146 288,147C287,148 281,153 276,158C271,163 263,170 259,174C255,177 249,183 246,186C240,191 239,192 239,193C239,194 242,197 253,209C268,224 291,249 296,255C300,259 304,263 305,264C306,265 312,271 317,277C322,283 328,289 329,290C330,291 335,297 340,302C352,315 357,320 357,320C358,320 373,298 379,288C384,280 396,261 397,260C397,260 398,258 399,257C400,256 401,254 401,254C402,253 407,246 412,237C417,228 422,221 423,220C424,220 425,218 425,217C426,215 427,214 427,214C427,214 428,213 429,211C429,210 430,208 431,208C432,207 436,201 440,194C444,187 448,181 449,180C450,180 451,178 451,177C452,175 453,174 453,174C454,174 454,174 454,173C454,172 469,149 471,146C472,146 473,144 473,143C474,141 475,140 475,140C475,140 476,139 477,138C477,136 483,128 489,118C553,20 554,19 555,19C556,18 578,18 603,18C657,18 650,16 659,34C663,40 667,48 669,52C671,56 676,67 682,77C687,87 692,98 694,100C696,104 700,111 709,128C711,133 715,139 717,142C718,146 722,153 725,158C727,163 731,170 732,172C734,174 738,182 741,189C745,196 749,204 751,208C756,216 765,234 770,244C789,280 788,277 776,278C766,279 758,281 750,282C744,283 740,284 727,286C721,287 717,288 705,290C702,290 701,290 701,289C700,288 700,285 699,283C698,281 697,277 697,276C697,275 696,272 695,269C695,267 693,263 693,261C692,258 691,255 691,254C691,253 690,249 689,247C687,239 686,236 685,234C685,232 684,230 683,228C682,226 680,222 679,218C677,215 676,212 676,212C676,211 674,208 672,204C659,182 640,166 622,161C611,158 607,158 598,158C585,158 575,160 559,167C542,175 521,200 512,224C511,227 509,233 507,238C503,248 502,251 501,253C500,254 500,255 500,256C500,257 499,259 498,262C496,267 494,270 493,274C491,279 486,289 474,314C470,324 466,333 463,340C461,343 459,349 457,352C455,356 454,359 454,360C454,361 450,364 443,366C439,367 436,369 434,369C433,369 428,372 422,374C411,378 408,379 403,381C400,383 399,383 386,388C373,393 372,393 367,395C365,396 359,399 353,401C347,403 340,406 337,408C334,409 332,410 331,410C331,410 328,411 324,413C321,415 318,416 317,416C317,416 300,424 298,425C295,427 295,427 282,413ZM767,425C738,425 735,425 734,423C734,422 733,421 733,420C733,418 732,416 732,414C731,410 728,397 726,389C725,387 725,383 724,381C722,374 721,367 720,363C718,352 717,349 717,348C716,346 718,344 722,344C724,343 728,343 730,342C738,340 744,339 764,336C767,336 772,335 776,334C791,331 794,331 803,330C813,329 813,329 816,334C833,364 837,376 833,376C829,376 816,388 813,395C810,401 809,412 811,414C812,414 812,415 812,416C812,416 813,419 814,420C815,422 816,424 816,424C815,426 817,426 767,425ZM946,424C944,424 934,406 934,405C934,405 933,404 932,402C931,401 929,397 927,394C926,391 923,387 922,385C921,382 921,382 929,374C939,364 947,353 951,342C962,314 942,285 906,276C896,273 891,273 876,272C857,271 857,271 853,264C852,261 849,256 847,253C845,250 844,247 844,247C844,246 844,246 843,246C843,246 842,245 842,244C841,242 837,235 831,225C829,222 828,219 828,219C828,218 828,218 827,218C827,218 826,217 825,216C824,212 818,201 817,200C817,200 816,198 814,196C813,193 811,190 810,188C809,185 807,182 805,179C804,177 802,173 801,171C799,168 797,165 796,163C795,161 793,157 792,156C791,154 789,150 788,148C787,146 785,144 785,144C785,143 782,139 780,134C778,130 775,125 774,124C773,122 772,121 772,121C772,120 771,118 769,115C765,109 763,104 760,98C758,96 757,94 757,94C757,94 756,92 754,90C753,87 751,84 750,82C749,79 747,76 745,74C744,71 742,67 740,64C739,62 736,57 735,54C733,51 731,48 731,48C730,46 728,43 722,32C720,27 717,23 717,22C714,18 714,18 781,18C817,18 846,18 847,19C848,19 850,21 851,24C853,26 855,30 856,33C857,35 860,39 862,43C864,47 867,52 868,55C870,58 873,63 874,66C876,69 878,74 880,76C881,78 884,84 886,88C888,92 891,96 891,96C891,97 894,101 896,106C898,110 901,115 902,117C903,119 906,123 908,127C910,131 912,135 913,138C915,140 917,144 919,146C920,149 924,156 927,161C930,166 932,170 932,171C932,171 934,174 935,177C937,180 940,185 942,189C948,199 951,205 956,213C958,217 960,220 960,221C960,225 966,217 979,192C981,188 988,176 994,165C1009,139 1010,136 1013,131C1015,128 1018,122 1021,117C1026,108 1028,105 1035,93C1036,91 1039,86 1041,82C1043,78 1046,73 1048,70C1049,67 1053,61 1056,56C1058,51 1062,44 1064,41C1066,37 1068,34 1068,33C1068,33 1076,19 1077,19C1078,18 1108,18 1143,18C1217,18 1211,17 1205,27C1204,29 1202,33 1201,35C1200,37 1199,38 1199,38C1198,38 1198,38 1198,39C1198,39 1197,42 1195,45C1193,48 1190,53 1189,56C1187,59 1185,63 1184,64C1183,66 1182,67 1182,67C1182,68 1181,70 1179,73C1175,79 1173,84 1170,90C1168,92 1167,94 1167,94C1167,94 1166,96 1165,97C1164,98 1163,101 1162,103C1159,107 1156,113 1152,120C1151,122 1149,125 1149,126C1148,127 1146,131 1141,140C1139,143 1137,147 1136,148C1135,150 1134,151 1134,151C1134,152 1133,154 1131,157C1129,160 1126,165 1125,168C1123,171 1121,175 1120,176C1119,178 1118,179 1118,179C1118,180 1116,183 1114,187C1112,190 1110,193 1110,194C1110,194 1108,197 1106,201C1103,205 1100,211 1098,214C1087,234 1084,239 1083,240C1083,241 1081,244 1079,247C1078,250 1073,258 1069,265C1065,272 1062,277 1062,278C1062,278 1061,280 1059,283C1056,288 1051,297 1045,308C1043,311 1041,315 1039,317C1038,319 1033,328 1029,336C1024,344 1016,358 1011,366C1006,375 999,387 996,394C990,403 978,424 977,425C977,426 947,425 946,424ZM1406,335C1419,332 1424,330 1436,324C1461,312 1479,294 1492,270C1502,250 1506,225 1503,207C1493,153 1461,118 1407,105C1400,103 1369,103 1364,105C1362,105 1358,106 1354,107C1351,108 1348,109 1348,109C1347,110 1346,110 1345,110C1344,110 1342,110 1341,111C1340,111 1336,114 1331,116C1300,132 1278,159 1269,192C1269,194 1268,197 1267,200C1266,205 1266,235 1267,241C1269,250 1270,254 1271,255C1272,256 1272,257 1272,258C1272,259 1273,261 1274,263C1275,266 1276,269 1277,271C1278,273 1279,274 1279,274C1280,274 1280,274 1280,275C1280,280 1302,305 1315,314C1321,319 1336,326 1343,329C1345,330 1347,331 1348,331C1354,333 1358,334 1361,334C1362,334 1364,335 1366,335C1368,336 1400,336 1406,335ZM587,305C586,304 585,304 584,304C583,304 579,302 575,301C545,287 536,248 556,222C562,215 573,206 576,206C577,206 578,206 579,205C583,202 604,200 611,203C632,211 644,224 649,243C655,268 638,297 612,304C607,306 589,306 587,305ZM1371,285C1370,284 1368,284 1367,284C1366,284 1364,284 1363,283C1362,283 1359,281 1356,280C1322,264 1308,226 1325,191C1332,177 1349,163 1364,159C1366,158 1369,158 1371,157C1376,156 1392,156 1397,157C1410,160 1415,163 1423,169C1453,191 1459,232 1436,261C1429,272 1416,280 1400,285C1396,286 1373,286 1371,285Z' };
  const logoSVG = (color, cls) => `<svg class="${cls || ''}" viewBox="0 0 ${LOGO.w} ${LOGO.h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="KAVO Grid"><path fill="${color}" fill-rule="evenodd" d="${LOGO.d}"/></svg>`;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const longDate = (iso) => { const d = new Date(iso); return isNaN(d) ? (iso || '') : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); };
  const shortDate = (iso) => { const d = new Date(iso); return isNaN(d) ? (iso || '') : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); };

  // ── Letterhead details (editable in "Letterhead settings") ───────────────
  const LH_KEY = 'pps_letterhead';
  const base = window.PPS_COMPANY || {};
  const LH_DEFAULT = {
    name: 'Kavo Grid (U) Ltd.',
    tagline: 'Electrical Distribution · Automation · Power',
    address: base.address || 'Plot 24, Ntinda Industrial Area, Kampala, Uganda',
    postal: base.postal || 'P.O. Box 219047, Kampala – Uganda',
    phone: '+256 764 250 125',
    email: 'hillary@kavogrid.org',
    web: 'www.kavogrid.org',
    tin: base.tin || '1059988191',
  };
  const LetterheadStore = (() => {
    const read = () => { try { const r = JSON.parse(localStorage.getItem(LH_KEY) || 'null'); return r && typeof r === 'object' ? { ...LH_DEFAULT, ...r } : { ...LH_DEFAULT }; } catch (e) { return { ...LH_DEFAULT }; } };
    let v = read(); const subs = new Set();
    window.addEventListener('pps-sync', (e) => { if (e.detail && e.detail.key === LH_KEY) { v = read(); subs.forEach((f) => f(v)); } });
    return {
      get: () => v,
      save: (x) => { v = { ...LH_DEFAULT, ...x }; try { localStorage.setItem(LH_KEY, JSON.stringify(v)); } catch (e) {} subs.forEach((f) => f(v)); },
      reset: () => { v = { ...LH_DEFAULT }; try { localStorage.setItem(LH_KEY, JSON.stringify(v)); } catch (e) {} subs.forEach((f) => f(v)); },
      sub: (f) => { subs.add(f); return () => subs.delete(f); },
    };
  })();
  function useLetterhead() { const [v, set] = React.useState(LetterheadStore.get()); React.useEffect(() => LetterheadStore.sub(set), []); return v; }

  // ── Letters store (pps_letters) with continuous numbering ────────────────
  const KEY = 'pps_letters', SEQ_KEY = 'pps_letters_seq';
  const LetterStore = (() => {
    const read = () => { try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); return Array.isArray(r) ? r : []; } catch (e) { return []; } };
    let list = read(); const subs = new Set();
    const emit = () => { list = list.slice(); subs.forEach((f) => f(list)); };
    const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} };
    window.addEventListener('pps-sync', (e) => { if (e.detail && e.detail.key === KEY) { list = read(); emit(); } });
    const floor = () => { let f = 0; try { f = Number(localStorage.getItem(SEQ_KEY)) || 0; } catch (e) {} return list.reduce((m, x) => Math.max(m, Number(x.seq) || 0), f); };
    return {
      all: () => list,
      sub: (f) => { subs.add(f); return () => subs.delete(f); },
      nextNumber: () => { const s = floor() + 1; return { seq: s, number: 'KG/LTR/' + new Date().getFullYear() + '/' + String(s).padStart(4, '0') }; },
      save: (x) => {
        try { localStorage.setItem(SEQ_KEY, String(Math.max(floor(), Number(x.seq) || 0))); } catch (e) {}
        const i = list.findIndex((y) => y.id === x.id); x = { ...x, updatedAt: new Date().toISOString() };
        if (i >= 0) list[i] = x; else list.unshift(x); persist(); emit(); return x;
      },
      remove: (id) => { list = list.filter((x) => x.id !== id); persist(); emit(); },
    };
  })();
  function useLetters() { const [l, set] = React.useState(LetterStore.all()); React.useEffect(() => LetterStore.sub(set), []); return l; }

  // ── Body text → HTML. Blank line = new paragraph; "- " lines = bullets;
  //    "1. " lines = numbered list; **text** = bold.
  function bodyHTML(text) {
    const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    const BUL = /^\s*[-•*]\s+/, NUM = /^\s*\d+[.)]\s+/;
    return String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map((b) => {
      const lines = b.split('\n').filter((l) => l.trim() !== '');
      let out = '', para = [], list = null, kind = '';
      const flushP = () => { if (para.length) { out += '<p>' + para.map(inline).join('<br>') + '</p>'; para = []; } };
      const flushL = () => { if (list) { out += `<${kind}>` + list.map((l) => '<li>' + inline(l) + '</li>').join('') + `</${kind}>`; list = null; } };
      lines.forEach((l) => {
        const k = BUL.test(l) ? 'ul' : NUM.test(l) ? 'ol' : '';
        if (k) { flushP(); if (!list || kind !== k) { flushL(); list = []; kind = k; } list.push(l.replace(k === 'ul' ? BUL : NUM, '')); }
        else { flushL(); para.push(l); }
      });
      flushP(); flushL();
      return out;
    }).join('');
  }

  // ── Printable A4 letter (letterhead repeats on every page) ───────────────
  const ICO = {
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    mail: '<rect x="2.5" y="4.5" width="19" height="15" rx="2"/><path d="m3 6 9 7 9-7"/>',
    web: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.8 3.9 6 3.9 9.5S14.6 18.7 12 21.5C9.4 18.7 8.1 15.5 8.1 12S9.4 5.3 12 2.5z"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  };
  const ico = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="${AMBER}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICO[n]}</svg>`;
  const rings = () => {
    let s = '';
    [[205, 290], [178, 300], [212, 252]].forEach(([cx, cy]) => {
      s += `<circle cx="${cx}" cy="${cy}" r="27" fill="#fff"/>`;
      for (let i = 0; i < 5; i++) s += `<circle cx="${cx}" cy="${cy}" r="${7 + i * 5}" fill="none" stroke="#EEF1F6" stroke-width="2.1"/>`;
    });
    return `<svg class="lh-rings" viewBox="140 215 70 82" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
  };

  const LETTER_CSS = `
@page{size:A4;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff}
body{font-family:'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',sans-serif;color:${NAVY};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.lh-top{position:fixed;top:0;left:0;width:210mm;height:46mm;z-index:2}
.lh-bar{position:absolute;top:0;left:0;width:210mm;height:2.6mm;background:${NAVY}}
.lh-bar i{position:absolute;left:0;top:0;width:52mm;height:2.6mm;background:${AMBER}}
.lh-logo{position:absolute;left:18mm;top:11mm;width:50mm;height:auto}
.lh-co{position:absolute;right:18mm;top:9.5mm;text-align:right;width:105mm}
.lh-name{font-size:12.5pt;font-weight:800;letter-spacing:.02em}
.lh-tag{font-size:6.6pt;font-weight:700;letter-spacing:.22em;text-transform:uppercase;color:#B7791F;margin-top:1mm}
.lh-addr{font-size:7.9pt;font-weight:500;color:${GREY};line-height:1.6;margin-top:2.2mm}
.lh-addr b{color:${NAVY};font-weight:700}
.lh-rule{position:absolute;left:18mm;right:18mm;top:41.5mm;height:.35mm;background:${NAVY}}
.lh-rule i{position:absolute;left:0;top:-.45mm;width:26mm;height:1.25mm;background:${AMBER}}
.lh-foot{position:fixed;left:0;bottom:0;width:210mm;height:16mm;z-index:2}
.lh-foot .band{position:absolute;left:0;bottom:0;width:210mm;height:11mm;background:${NAVY};display:flex;align-items:center;justify-content:center;gap:6.5mm;color:#fff;font-size:7.4pt;font-weight:600}
.lh-foot .band span{display:inline-flex;align-items:center;gap:1.6mm;white-space:nowrap}
.lh-foot .band svg{width:3.1mm;height:3.1mm}
.lh-foot .line{position:absolute;left:0;bottom:11mm;width:210mm;height:.9mm;background:${AMBER}}
.lh-foot .reg{position:absolute;left:18mm;right:18mm;bottom:13.4mm;font-size:6.4pt;color:${FAINT};font-weight:600;letter-spacing:.08em;text-align:center;text-transform:uppercase}
.lh-rings{position:fixed;right:0;bottom:16mm;width:70mm;height:82mm;z-index:0}
table.lh-page{width:210mm;border-collapse:collapse;position:relative;z-index:1}
table.lh-page td{padding:0 20mm}
.sp-top{height:54mm}.sp-bot{height:26mm}
.l-meta{display:flex;justify-content:space-between;align-items:flex-start;font-size:9.4pt;line-height:1.6}
.l-meta .k{color:${FAINT};font-weight:700;font-size:7.6pt;letter-spacing:.12em;text-transform:uppercase}
.l-meta .v{font-weight:700}
.l-to{margin-top:8mm;font-size:10.2pt;line-height:1.55}
.l-to .n{font-weight:800}
.l-to .muted{color:${GREY}}
.l-sal{margin-top:7mm;font-size:10.6pt}
.l-sub{margin-top:4mm;font-size:10.6pt;font-weight:800;text-transform:uppercase;letter-spacing:.02em;text-decoration:underline;text-underline-offset:1.2mm;text-decoration-thickness:.25mm}
.l-body{margin-top:4.5mm;font-size:10.6pt;line-height:1.62;text-align:justify;hyphens:auto;color:#1A2740}
.l-body p{margin:0 0 3.6mm}
.l-body p+ul,.l-body p+ol{margin-top:-2mm}
.l-body ul,.l-body ol{margin:0 0 3.6mm 6mm}
.l-body li{margin:0 0 1.2mm;padding-left:1mm}
.l-close{margin-top:5mm;font-size:10.6pt;break-inside:avoid;page-break-inside:avoid}
.l-close .for{margin-top:1mm;font-weight:700}
.l-sign{height:17mm;position:relative}
.l-sign .stamp{position:absolute;left:52mm;top:1mm;width:30mm;height:16mm;border:.3mm dashed #C9D2E0;border-radius:2mm;color:#AEB9CB;font-size:6.5pt;font-weight:700;letter-spacing:.14em;display:flex;align-items:center;justify-content:center;text-transform:uppercase}
.l-sigline{width:62mm;height:.3mm;background:${NAVY};margin-bottom:1.6mm}
.l-signame{font-weight:800;font-size:10.6pt}
.l-sigtitle{color:${GREY};font-size:9.4pt;font-weight:600}
.l-extra{margin-top:6mm;font-size:9pt;color:${GREY};line-height:1.6}
.l-extra b{color:${NAVY}}
`;

  function letterHTML(L, lh, opts) {
    const blank = !!(opts && opts.blank);
    const head = `
<div class="lh-top">
  <div class="lh-bar"><i></i></div>
  ${logoSVG(NAVY, 'lh-logo')}
  <div class="lh-co">
    <div class="lh-name">${esc(String(lh.name).toUpperCase())}</div>
    <div class="lh-tag">${esc(lh.tagline)}</div>
    <div class="lh-addr">${esc(lh.address)}<br>${esc(lh.postal)}<br><b>Tel</b> ${esc(lh.phone)} &nbsp;·&nbsp; <b>Email</b> ${esc(lh.email)}<br><b>Web</b> ${esc(lh.web)} &nbsp;·&nbsp; <b>TIN</b> ${esc(lh.tin)}</div>
  </div>
  <div class="lh-rule"><i></i></div>
</div>
${rings()}
<div class="lh-foot">
  <div class="reg">${esc(lh.name)} &nbsp;·&nbsp; ${esc(lh.tagline)}</div>
  <div class="line"></div>
  <div class="band"><span>${ico('phone')}${esc(lh.phone)}</span><span>${ico('mail')}${esc(lh.email)}</span><span>${ico('web')}${esc(lh.web)}</span><span>${ico('pin')}${esc(String(lh.address).replace(/,?\s*Uganda$/i, ''))}</span></div>
</div>`;
    let content = '';
    if (!blank) {
      const to = L.to || {};
      const addr = String(to.address || '').split('\n').filter((x) => x.trim()).map((x) => `<div>${esc(x)}</div>`).join('');
      const list = (label, v) => (String(v || '').trim() ? `<div><b>${label}:</b> ${esc(v).replace(/\n/g, ', ')}</div>` : '');
      content = `
<div class="l-meta">
  <div><div><span class="k">Our Ref</span>&nbsp; <span class="v">${esc(L.number)}</span></div>${L.yourRef ? `<div><span class="k">Your Ref</span>&nbsp; <span class="v">${esc(L.yourRef)}</span></div>` : ''}</div>
  <div style="text-align:right"><span class="k">Date</span>&nbsp; <span class="v">${esc(longDate(L.date))}</span></div>
</div>
<div class="l-to">
  ${to.name ? `<div class="n">${esc(to.name)}</div>` : ''}
  ${to.title ? `<div class="muted">${esc(to.title)}</div>` : ''}
  ${to.company ? `<div class="n">${esc(to.company)}</div>` : ''}
  ${addr}
</div>
${L.salutation ? `<div class="l-sal">${esc(L.salutation)}</div>` : ''}
${L.subject ? `<div class="l-sub">RE: ${esc(L.subject)}</div>` : ''}
<div class="l-body">${bodyHTML(L.body)}</div>
<div class="l-close">
  <div>${esc(L.closing || 'Yours faithfully,')}</div>
  <div class="for">For and on behalf of ${esc(lh.name)}</div>
  <div class="l-sign">${L.showStamp !== false ? '<div class="stamp">Company stamp</div>' : ''}</div>
  <div class="l-sigline"></div>
  <div class="l-signame">${esc(L.signer || '')}</div>
  <div class="l-sigtitle">${esc(L.signerTitle || '')}</div>
</div>
${(String(L.enclosures || '').trim() || String(L.cc || '').trim()) ? `<div class="l-extra">${list('Encl', L.enclosures)}${list('cc', L.cc)}</div>` : ''}`;
    }
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(blank ? 'KAVO Grid letterhead' : (L.number || 'Letter').replace(/\//g, '-'))}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${LETTER_CSS}</style></head><body>${head}
<table class="lh-page"><thead><tr><td><div class="sp-top"></div></td></tr></thead>
<tfoot><tr><td><div class="sp-bot"></div></td></tr></tfoot>
<tbody><tr><td>${content}</td></tr></tbody></table></body></html>`;
  }

  // Print through a hidden iframe so admin styles never leak into the page.
  // The browser's print dialog offers "Save as PDF".
  function printLetter(L, opts) {
    const lh = LetterheadStore.get();
    const old = document.getElementById('kg-letter-print'); if (old) old.remove();
    const f = document.createElement('iframe');
    f.id = 'kg-letter-print';
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(f);
    const doc = f.contentDocument; doc.open(); doc.write(letterHTML(L || {}, lh, opts)); doc.close();
    const prev = document.title; const name = opts && opts.blank ? 'KAVO-Grid-Letterhead' : String((L && L.number) || 'Letter').replace(/\//g, '-');
    document.title = name;
    const restore = () => { document.title = prev; };
    try { f.contentWindow.addEventListener('afterprint', () => setTimeout(restore, 400)); } catch (e) {}
    const go = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { restore(); } };
    const ready = f.contentWindow.document.fonts ? f.contentWindow.document.fonts.ready : Promise.resolve();
    Promise.race([ready, new Promise((r) => setTimeout(r, 2500))]).then(() => setTimeout(go, 200));
  }

  // ── Starter templates ────────────────────────────────────────────────────
  const TEMPLATES = [
    { id: 'blank', name: 'Blank letter', subject: '', body: '' },
    { id: 'intro', name: 'Company introduction', subject: 'Introduction of Kavo Grid (U) Ltd. as your electrical supplies partner',
      body: 'We are pleased to introduce Kavo Grid (U) Ltd., a Kampala-based supplier of electrical distribution, automation and power equipment serving contractors, factories, institutions and facility managers across Uganda.\n\nOur range covers:\n- Circuit protection, distribution boards and switchgear\n- Cables, wiring devices and lighting\n- Motors, drives, control gear and automation\n- Power solutions, installation materials and accessories\n\nWe supply genuine products from recognised brands at competitive trade prices, with fast delivery within Kampala and nationwide. Our team can also prepare quotations and bills of quantities for your projects.\n\nWe would welcome the opportunity to be added to your list of approved suppliers. Kindly find our company profile enclosed. Please do not hesitate to contact us for any enquiry or quotation.' },
    { id: 'quote', name: 'Quotation cover letter', subject: 'Quotation for the supply of electrical materials',
      body: 'Thank you for your enquiry. We are pleased to submit our quotation for the supply of the electrical materials listed in the attached schedule.\n\nPlease note the following:\n1. Prices are valid for 30 days from the date of this letter.\n2. Delivery will be made within the agreed lead time upon receipt of your Local Purchase Order.\n3. Payment terms are as stated on the attached quotation.\n\nShould you require any clarification or wish to discuss alternative brands or quantities, please contact us. We look forward to serving you.' },
    { id: 'reminder', name: 'Payment reminder', subject: 'Reminder of outstanding balance on your account',
      body: 'We thank you for your continued business with Kavo Grid (U) Ltd.\n\nOur records show an outstanding balance of **UGX ________** on your account in respect of goods delivered under the invoices / delivery notes listed in the enclosed statement.\n\nWe kindly request that this amount be settled within seven (7) days from the date of this letter. If payment has already been made, please share the payment reference so that we can update our records, and accept our thanks.\n\nFor any query regarding this statement, please contact our accounts office on the details below.' },
    { id: 'delivery', name: 'Delivery confirmation', subject: 'Confirmation of delivery of goods',
      body: 'This is to confirm that the goods ordered under your Local Purchase Order No. ________ have been delivered in full and in good condition, as detailed on Delivery Note No. ________.\n\nKindly acknowledge receipt by signing and returning a copy of this letter. We thank you for choosing Kavo Grid (U) Ltd. and look forward to supporting your future requirements.' },
  ];
  const SALUTATIONS = ['Dear Sir/Madam,', 'Dear Sir,', 'Dear Madam,', 'Dear Client,', 'To whom it may concern,'];
  const CLOSINGS = ['Yours faithfully,', 'Yours sincerely,', 'Kind regards,'];

  function blankLetter(auth, tpl) {
    const n = LetterStore.nextNumber();
    return {
      id: A_uid ? A_uid('ltr_') : 'ltr_' + Date.now().toString(36), seq: n.seq, number: n.number, date: todayISO(), yourRef: '',
      to: { name: '', title: '', company: '', address: '' },
      salutation: SALUTATIONS[0], subject: (tpl && tpl.subject) || '', body: (tpl && tpl.body) || '',
      closing: CLOSINGS[0], signer: (auth && auth.name) || 'Twebaze Hillary', signerTitle: (auth && auth.title && !/admin/i.test(auth.title)) ? auth.title : 'Executive Director',
      enclosures: '', cc: '', showStamp: true, status: 'Draft', createdBy: (auth && auth.name) || '', createdAt: new Date().toISOString(),
    };
  }

  // ── Live A4 preview (scaled iframe) ──────────────────────────────────────
  function Preview({ letter, blank, width = 430 }) {
    const lh = useLetterhead();
    const scale = width / 794;
    const html = React.useMemo(() => letterHTML(letter || {}, lh, { blank }), [letter, lh, blank]);
    return (
      <div style={{ width, height: Math.round(1123 * scale), borderRadius: 6, overflow: 'hidden', boxShadow: '0 10px 30px rgba(11,26,51,.16), 0 0 0 1px rgba(11,26,51,.06)', background: '#fff', flexShrink: 0 }}>
        <iframe title="Letter preview" srcDoc={html} style={{ width: 794, height: 1123, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0', pointerEvents: 'none' }} />
      </div>
    );
  }

  // ── Editor ───────────────────────────────────────────────────────────────
  function LetterEditor({ initial, onClose }) {
    const [L, setL] = React.useState(initial);
    const [err, setErr] = React.useState('');
    const set = (k) => (e) => { const v = e && e.target ? e.target.value : e; setL((s) => ({ ...s, [k]: v })); };
    const setTo = (k) => (e) => { const v = e.target.value; setL((s) => ({ ...s, to: { ...s.to, [k]: v } })); };
    const save = (then) => {
      if (!String(L.to.name || L.to.company || '').trim()) return setErr('Enter who the letter is addressed to (a name or a company).');
      if (!String(L.body || '').trim()) return setErr('The letter body is empty.');
      setErr('');
      const x = LetterStore.save(L);
      ToastStore.push(`${x.number} saved.`, { title: 'Letter saved', icon: 'check', tone: 'ok' });
      if (then === 'print') printLetter(x);
      onClose();
    };
    const twoCol = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 };
    const hint = { fontSize: 12, fontWeight: 600, color: T.sub, marginTop: 6, lineHeight: 1.5 };
    return (
      <Modal title={initial.updatedAt ? 'Edit letter' : 'New letter'} sub={`${L.number} · printed on the KAVO Grid letterhead`} width={1240} onClose={onClose}
        footer={<React.Fragment>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="dark" icon="check" onClick={() => save()}>Save</Button>
          <Button variant="primary" icon="download" onClick={() => save('print')}>Save &amp; print / PDF</Button>
        </React.Fragment>}>
        {err && <div style={{ background: T.redWash, color: T.red, borderRadius: 11, padding: '10px 13px', fontSize: 13, fontWeight: 700, marginBottom: 14 }}>{err}</div>}
        <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 520px', minWidth: 0, display: 'grid', gap: 14 }}>
            <div style={{ ...twoCol, gridTemplateColumns: '1fr 1fr 1fr' }}>
              <Field label="Our ref"><Input value={L.number} onChange={set('number')} /></Field>
              <Field label="Date"><Input type="date" value={L.date} onChange={set('date')} /></Field>
              <Field label="Your ref" hint="optional"><Input value={L.yourRef} onChange={set('yourRef')} placeholder="e.g. LPO 0234" /></Field>
            </div>
            <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 }}>Addressed to</div>
            <div style={twoCol}>
              <Field label="Name"><Input value={L.to.name} onChange={setTo('name')} placeholder="e.g. The Procurement Manager" /></Field>
              <Field label="Title / position" hint="optional"><Input value={L.to.title} onChange={setTo('title')} placeholder="e.g. Head of Procurement" /></Field>
              <Field label="Company" full><Input value={L.to.company} onChange={setTo('company')} placeholder="e.g. Fairway Hotel Ltd" /></Field>
              <Field label="Address" hint="one line per row" full><Textarea rows={3} value={L.to.address} onChange={setTo('address')} placeholder={'P.O. Box ...\nKampala, Uganda'} /></Field>
            </div>
            <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 }}>Letter</div>
            <div style={twoCol}>
              <Field label="Salutation"><Select value={L.salutation} onChange={set('salutation')} options={Array.from(new Set([...SALUTATIONS, L.salutation]))} /></Field>
              <Field label="Closing"><Select value={L.closing} onChange={set('closing')} options={Array.from(new Set([...CLOSINGS, L.closing]))} /></Field>
            </div>
            <Field label="Subject" hint="printed as RE: in capitals"><Input value={L.subject} onChange={set('subject')} placeholder="e.g. Quotation for the supply of electrical materials" /></Field>
            <Field label="Body">
              <Textarea rows={14} value={L.body} onChange={set('body')} placeholder="Type your letter here…" style={{ fontSize: 14.5, lineHeight: 1.6 }} />
              <div style={hint}>Leave a blank line between paragraphs. Start lines with <b>- </b> for bullets or <b>1. </b> for a numbered list. Wrap words in <b>**double stars**</b> for bold.</div>
            </Field>
            <div style={twoCol}>
              <Field label="Signed by"><Input value={L.signer} onChange={set('signer')} /></Field>
              <Field label="Signer title"><Input value={L.signerTitle} onChange={set('signerTitle')} /></Field>
              <Field label="Enclosures" hint="optional"><Input value={L.enclosures} onChange={set('enclosures')} placeholder="e.g. Company profile, Quotation KG-Q-2026-0014" /></Field>
              <Field label="cc" hint="optional"><Input value={L.cc} onChange={set('cc')} placeholder="e.g. Finance Manager" /></Field>
              <Field label="Status"><Select value={L.status} onChange={set('status')} options={['Draft', 'Sent']} /></Field>
              <Field label="Stamp box">
                <label style={{ display: 'flex', alignItems: 'center', gap: 9, height: 42, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                  <input type="checkbox" checked={L.showStamp !== false} onChange={(e) => setL((s) => ({ ...s, showStamp: e.target.checked }))} style={{ width: 17, height: 17 }} />Show “Company stamp” box</label>
              </Field>
            </div>
          </div>
          <div style={{ flex: '0 0 auto', position: 'sticky', top: 90 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 }}>Live preview · A4</div>
            <Preview letter={L} />
            <div style={{ ...hint, maxWidth: 430 }}>In the print window choose <b>Save as PDF</b> (or your printer). Keep “Background graphics” on so the letterhead colours print.</div>
          </div>
        </div>
      </Modal>
    );
  }

  // ── Letterhead settings ──────────────────────────────────────────────────
  function LetterheadSettings({ onClose }) {
    const lh = useLetterhead();
    const [f, setF] = React.useState(lh);
    const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
    const auth = useAuth ? useAuth() : null;
    const isAdmin = !!auth && auth.role === 'admin';
    return (
      <Modal title="Letterhead settings" sub="Company details printed on every letter" width={1100} onClose={onClose}
        footer={<React.Fragment>
          {isAdmin && <Button variant="ghost" onClick={() => { LetterheadStore.reset(); setF(LetterheadStore.get()); ToastStore.push('Letterhead details reset.', { title: 'Reset', icon: 'check', tone: 'info' }); }}>Reset to default</Button>}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {isAdmin && <Button variant="primary" icon="check" onClick={() => { LetterheadStore.save(f); ToastStore.push('Letterhead updated.', { title: 'Saved', icon: 'check', tone: 'ok' }); onClose(); }}>Save letterhead</Button>}
        </React.Fragment>}>
        {!isAdmin && <div style={{ background: T.surface, borderRadius: 11, padding: '10px 13px', fontSize: 13, fontWeight: 700, color: T.sub, marginBottom: 14 }}>Only an admin can change the letterhead.</div>}
        <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 420px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Company name" full><Input value={f.name} onChange={set('name')} disabled={!isAdmin} /></Field>
            <Field label="Tagline" full><Input value={f.tagline} onChange={set('tagline')} disabled={!isAdmin} /></Field>
            <Field label="Physical address" full><Input value={f.address} onChange={set('address')} disabled={!isAdmin} /></Field>
            <Field label="Postal address" full><Input value={f.postal} onChange={set('postal')} disabled={!isAdmin} /></Field>
            <Field label="Telephone"><Input value={f.phone} onChange={set('phone')} disabled={!isAdmin} /></Field>
            <Field label="Email"><Input value={f.email} onChange={set('email')} disabled={!isAdmin} /></Field>
            <Field label="Website"><Input value={f.web} onChange={set('web')} disabled={!isAdmin} /></Field>
            <Field label="TIN"><Input value={f.tin} onChange={set('tin')} disabled={!isAdmin} /></Field>
          </div>
          <PreviewWith lh={f} />
        </div>
      </Modal>
    );
  }
  function PreviewWith({ lh, width = 400 }) {
    const scale = width / 794;
    return (
      <div style={{ width, height: Math.round(1123 * scale), borderRadius: 6, overflow: 'hidden', boxShadow: '0 10px 30px rgba(11,26,51,.16), 0 0 0 1px rgba(11,26,51,.06)', flexShrink: 0 }}>
        <iframe title="Letterhead preview" srcDoc={letterHTML({}, { ...LH_DEFAULT, ...lh }, { blank: true })} style={{ width: 794, height: 1123, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0', pointerEvents: 'none' }} />
      </div>
    );
  }

  // ── Template picker ──────────────────────────────────────────────────────
  function TemplatePicker({ onPick, onClose }) {
    return (
      <Modal title="New letter" sub="Start from a template — everything stays editable" width={900} onClose={onClose}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14 }}>
          {TEMPLATES.map((t) => (
            <button key={t.id} onClick={() => onPick(t)} style={{ textAlign: 'left', border: `1.5px solid ${T.line}`, background: '#fff', borderRadius: 14, padding: '16px 16px 14px', cursor: 'pointer', fontFamily: F }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = T.blue; e.currentTarget.style.background = T.blueWash; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = T.line; e.currentTarget.style.background = '#fff'; }}>
              <div style={{ width: 36, height: 36, borderRadius: 10, background: t.id === 'blank' ? T.surface : T.blueWash, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                <Icon name={t.id === 'blank' ? 'plus' : 'doc'} size={18} color={T.blue} stroke={2.2} /></div>
              <div style={{ fontSize: 14.5, fontWeight: 800, color: T.ink }}>{t.name}</div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: T.sub, marginTop: 4, lineHeight: 1.45 }}>{t.subject || 'Start with an empty page on the letterhead.'}</div>
            </button>
          ))}
        </div>
      </Modal>
    );
  }

  // ── Main view ────────────────────────────────────────────────────────────
  function AdminLetters() {
    const auth = useAuth ? useAuth() : null;
    const list0 = useLetters();
    const [q, setQ] = React.useState('');
    const [st, setSt] = React.useState('All');
    const [edit, setEdit] = React.useState(null);
    const [pick, setPick] = React.useState(false);
    const [lhOpen, setLhOpen] = React.useState(false);
    const term = q.trim().toLowerCase();
    const list = list0.filter((x) => (st === 'All' || x.status === st)
      && (!term || [x.number, x.subject, x.to && x.to.name, x.to && x.to.company, x.signer].join(' ').toLowerCase().includes(term)))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (Number(b.seq) || 0) - (Number(a.seq) || 0));
    const del = (x) => ConfirmStore.open({ title: 'Delete letter', sub: x.number, body: 'Delete this letter? Its reference number will not be reused.', confirmLabel: 'Delete', danger: true,
      onConfirm: () => { LetterStore.remove(x.id); ToastStore.push(`${x.number} deleted.`, { title: 'Deleted', icon: 'minus', tone: 'warn' }); } });
    const dup = (x) => { const n = LetterStore.nextNumber(); setEdit({ ...x, id: (A_uid ? A_uid('ltr_') : 'ltr_' + Date.now().toString(36)), seq: n.seq, number: n.number, date: todayISO(), status: 'Draft', createdAt: new Date().toISOString(), updatedAt: undefined }); };
    return (
      <div>
        <PageHead title="Letters" sub={`${list0.length} letter${list0.length === 1 ? '' : 's'} · type, save and print on the KAVO Grid letterhead`}>
          <Button variant="ghost" icon="lock" onClick={() => setLhOpen(true)}>Letterhead settings</Button>
          <Button variant="ghost" icon="download" onClick={() => printLetter(null, { blank: true })}>Blank letterhead</Button>
          <Button icon="plus" onClick={() => setPick(true)}>New letter</Button>
        </PageHead>
        <Card pad={0} style={{ overflow: 'hidden' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', padding: '14px 16px', borderBottom: `1px solid ${T.line}` }}>
            <Search value={q} onChange={setQ} placeholder="Search ref, recipient, subject…" width={300} />
            <Select value={st} onChange={setSt} options={['All', 'Draft', 'Sent']} width={140} />
          </div>
          {list.length === 0
            ? <Empty icon="doc" title={list0.length ? 'No letters match' : 'No letters yet'} sub={list0.length ? 'Try another search.' : 'Click “New letter” to write your first letter on the KAVO Grid letterhead.'} />
            : <Table columns={[{ label: 'Ref' }, { label: 'Date' }, { label: 'Addressed to' }, { label: 'Subject' }, { label: 'Status' }, { label: '', align: 'right', width: 170 }]}>
              {list.map((x, i) => (
                <Row key={x.id} i={i} onClick={() => setEdit(x)}>
                  <Td style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{x.number}</Td>
                  <Td style={{ color: T.sub, fontWeight: 600, whiteSpace: 'nowrap' }}>{shortDate(x.date)}</Td>
                  <Td><div style={{ fontWeight: 800 }}>{(x.to && (x.to.company || x.to.name)) || '—'}</div>{x.to && x.to.company && x.to.name && <div style={{ fontSize: 12, color: T.sub, fontWeight: 600, marginTop: 2 }}>{x.to.name}</div>}</Td>
                  <Td style={{ fontWeight: 600, maxWidth: 360 }}><div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.subject || '—'}</div></Td>
                  <Td><span style={{ fontSize: 11.5, fontWeight: 800, padding: '4px 10px', borderRadius: 999, whiteSpace: 'nowrap', color: x.status === 'Sent' ? T.green : T.amberInk, background: x.status === 'Sent' ? T.greenWash : '#FFF3DC' }}>{x.status || 'Draft'}</span></Td>
                  <Td align="right"><div onClick={(e) => e.stopPropagation()} style={{ display: 'inline-flex', gap: 6 }}>
                    <IconBtn icon="doc" tone="blue" title="Open / edit" onClick={() => setEdit(x)} />
                    <IconBtn icon="download" tone="ink" title="Print / save PDF" onClick={() => printLetter(x)} />
                    <IconBtn icon="plus" tone="ink" title="Duplicate" onClick={() => dup(x)} />
                    <IconBtn icon="minus" tone="danger" title="Delete" onClick={() => del(x)} />
                  </div></Td>
                </Row>
              ))}
            </Table>}
        </Card>
        {pick && <TemplatePicker onClose={() => setPick(false)} onPick={(t) => { setPick(false); setEdit(blankLetter(auth, t)); }} />}
        {edit && <LetterEditor initial={edit} onClose={() => setEdit(null)} />}
        {lhOpen && <LetterheadSettings onClose={() => setLhOpen(false)} />}
      </div>
    );
  }

  Object.assign(window, { AdminLetters, LetterStore, useLetters, LetterheadStore, KG_letterHTML: letterHTML, KG_printLetter: printLetter });
})();
