export interface BoutiqueHolidayPreset {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  titleVi: string;
  titleEn: string;
  noteVi: string;
  noteEn: string;
  kind: "holiday" | "mega_sale";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 4th Friday of November (Black Friday). */
function getBlackFriday(year: number): string {
  const nov1 = new Date(year, 10, 1);
  const firstFridayOffset = (5 - nov1.getDay() + 7) % 7;
  const day = 1 + firstFridayOffset + 21;
  return `${year}-11-${pad2(day)}`;
}

const LUNAR_HOLIDAYS_BY_YEAR: Record<
  number,
  {
    tetStart: string;
    tetEnd: string;
    hungKings: string;
    midAutumn: string;
  }
> = {
  2025: {
    tetStart: "2025-01-29",
    tetEnd: "2025-02-02",
    hungKings: "2025-04-07",
    midAutumn: "2025-10-06",
  },
  2026: {
    tetStart: "2026-02-17",
    tetEnd: "2026-02-21",
    hungKings: "2026-04-26",
    midAutumn: "2026-09-25",
  },
  2027: {
    tetStart: "2027-02-06",
    tetEnd: "2027-02-10",
    hungKings: "2027-04-16",
    midAutumn: "2027-09-15",
  },
  2028: {
    tetStart: "2028-01-26",
    tetEnd: "2028-01-30",
    hungKings: "2028-04-04",
    midAutumn: "2028-10-03",
  },
  2029: {
    tetStart: "2029-02-13",
    tetEnd: "2029-02-17",
    hungKings: "2029-04-23",
    midAutumn: "2029-09-22",
  },
};

/**
 * Generates Vietnamese public holidays & high-converting fashion boutique sale dates
 * for a given Gregorian year. 100% offline.
 */
export function getHolidaysForYear(year: number): BoutiqueHolidayPreset[] {
  const list: BoutiqueHolidayPreset[] = [
    {
      id: `hol-${year}-ny`,
      startDate: `${year}-01-01`,
      titleVi: "Tết Dương lịch",
      titleEn: "New Year's Day",
      noteVi: "Dịp mở bán BST đầu năm & ưu đãi khai xuân.",
      noteEn: "New year launch & holiday shopping window.",
      kind: "holiday",
    },
    {
      id: `hol-${year}-val`,
      startDate: `${year}-02-14`,
      titleVi: "Lễ Tình nhân (Valentine)",
      titleEn: "Valentine's Day",
      noteVi: "Đẩy mạnh váy hẹn hò, gói quà & combo couple.",
      noteEn: "Date-night outfits, gift wrapping & couple sets.",
      kind: "holiday",
    },
    {
      id: `hol-${year}-iwd`,
      startDate: `${year}-03-08`,
      titleVi: "Quốc tế Phụ nữ 8/3",
      titleEn: "International Women's Day (8/3)",
      noteVi: "Cao điểm mua sắm quà tặng & váy áo nữ — nên lên hàng trước 7–10 ngày.",
      noteEn: "Peak womenswear & gifting period — stock up 7–10 days ahead.",
      kind: "holiday",
    },
    {
      id: `hol-${year}-reun`,
      startDate: `${year}-04-30`,
      endDate: `${year}-05-01`,
      titleVi: "Nghỉ lễ 30/4 – 1/5",
      titleEn: "Reunification & Labor Day",
      noteVi: "Nhu cầu cao đồ du lịch, maxi, set đi biển.",
      noteEn: "High demand for resortwear, travel sets & summer looks.",
      kind: "holiday",
    },
    {
      id: `hol-${year}-66`,
      startDate: `${year}-06-06`,
      titleVi: "Siêu sale giữa năm 6.6",
      titleEn: "6.6 Mid-Year Sale",
      noteVi: "Chiến dịch flash sale & xả nhẹ mẫu hè.",
      noteEn: "Mid-year flash sale & summer promo.",
      kind: "mega_sale",
    },
    {
      id: `hol-${year}-nat`,
      startDate: `${year}-09-02`,
      titleVi: "Quốc khánh 2/9",
      titleEn: "Vietnam National Day",
      noteVi: "Kỳ nghỉ lễ lớn & giao mùa thu.",
      noteEn: "Major national holiday & early autumn transition.",
      kind: "holiday",
    },
    {
      id: `hol-${year}-99`,
      startDate: `${year}-09-09`,
      titleVi: "Siêu sale 9.9",
      titleEn: "9.9 Super Shopping Day",
      noteVi: "Mở màn mùa sale quý 4 & hàng thu đông.",
      noteEn: "Q4 shopping kickoff & autumn arrivals.",
      kind: "mega_sale",
    },
    {
      id: `hol-${year}-1010`,
      startDate: `${year}-10-10`,
      titleVi: "Siêu sale 10.10",
      titleEn: "10.10 Double Day Sale",
      noteVi: "Chạy mã giảm giá & đẩy đơn livestream.",
      noteEn: "Voucher push & livestream campaign.",
      kind: "mega_sale",
    },
    {
      id: `hol-${year}-vwd`,
      startDate: `${year}-10-20`,
      titleVi: "Ngày Phụ nữ Việt Nam 20/10",
      titleEn: "Vietnamese Women's Day (20/10)",
      noteVi: "Dịp vàng cho thời trang nữ — chuẩn bị hộp quà & thiệp emxinh.house.",
      noteEn: "Key womenswear peak — prepare gift boxes & greeting cards.",
      kind: "holiday",
    },
    {
      id: `hol-${year}-1111`,
      startDate: `${year}-11-11`,
      titleVi: "Siêu sale 11.11",
      titleEn: "11.11 Singles' Day Sale",
      noteVi: "Ngày sale lớn nhất năm trên Taobao/TMall — lưu ý canh đặt hàng sớm.",
      noteEn: "Biggest Taobao/TMall sale of the year — plan supplier orders early.",
      kind: "mega_sale",
    },
    {
      id: `hol-${year}-bf`,
      startDate: getBlackFriday(year),
      titleVi: "Black Friday",
      titleEn: "Black Friday",
      noteVi: "Chương trình ưu đãi sâu & dọn kho cuối năm.",
      noteEn: "Deep markdowns & year-end clearance event.",
      kind: "mega_sale",
    },
    {
      id: `hol-${year}-1212`,
      startDate: `${year}-12-12`,
      titleVi: "Siêu sale 12.12",
      titleEn: "12.12 Year-End Sale",
      noteVi: "Đợt sale cuối năm & chốt đơn hàng trước Tết.",
      noteEn: "Year-end double-day sale & final pre-Tet imports.",
      kind: "mega_sale",
    },
    {
      id: `hol-${year}-xmas`,
      startDate: `${year}-12-24`,
      endDate: `${year}-12-25`,
      titleVi: "Giáng sinh (Noel)",
      titleEn: "Christmas",
      noteVi: "BST Noel tông đỏ rượu / kem / đen & phụ kiện mùa lễ hội.",
      noteEn: "Festive berry / cream / noir holiday capsule.",
      kind: "holiday",
    },
  ];

  const lunar = LUNAR_HOLIDAYS_BY_YEAR[year];
  if (lunar) {
    list.push(
      {
        id: `hol-${year}-tet`,
        startDate: lunar.tetStart,
        endDate: lunar.tetEnd,
        titleVi: "Tết Nguyên Đán",
        titleEn: "Lunar New Year (Tết)",
        noteVi: "Lịch nghỉ Tết (lưu ý biên Trung Quốc nghỉ sớm trước Tết 2–3 tuần).",
        noteEn: "Lunar New Year holiday (note supplier shipping closes 2–3 weeks prior).",
        kind: "holiday",
      },
      {
        id: `hol-${year}-hung`,
        startDate: lunar.hungKings,
        titleVi: "Giỗ Tổ Hùng Vương (10/3 ÂL)",
        titleEn: "Hung Kings' Commemoration Day",
        noteVi: "Ngày nghỉ lễ quốc gia.",
        noteEn: "Vietnamese public holiday.",
        kind: "holiday",
      },
      {
        id: `hol-${year}-midautumn`,
        startDate: lunar.midAutumn,
        titleVi: "Tết Trung Thu (15/8 ÂL)",
        titleEn: "Mid-Autumn Festival",
        noteVi: "Dịp lên đồ chụp ảnh phố lồng đèn & mini game khách hàng.",
        noteEn: "Festive lookbook & customer engagement opportunity.",
        kind: "holiday",
      }
    );
  }

  return list.sort((a, b) => a.startDate.localeCompare(b.startDate));
}
