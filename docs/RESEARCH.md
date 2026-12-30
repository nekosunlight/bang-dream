# Phase 1: กลไกเกม แหล่งข้อมูล และ schema

อ่านแหล่งข้อมูลเมื่อ 2026-12-30 ตัวเลขทั้งหมดมาจากเว็บแฟนเมด **ยังไม่มีตัวเลขใดตรวจกับในเกมโดยตรง**

สถานะที่ใช้ในเอกสารนี้

- **ทดสอบแล้ว** คือโค้ดใน `src/engine` คำนวณได้ตรงกับตัวอย่างตัวเลขที่แหล่งอ้างอิงเผยแพร่
- **มีแหล่งอ้างอิง** คือมีกฎระบุไว้ แต่ยังไม่มีตัวอย่างตัวเลขให้เทียบ
- **ไม่ทราบ** คือยังห้ามใช้คำนวณ

## 1. แหล่งข้อมูล

| แหล่ง | ใช้ทำอะไร | ข้อจำกัด |
|---|---|---|
| [Haneoka API](https://docs.haneoka.org/) | แหล่งหลัก แยก `intl` กับ `jp` ไม่ต้องใช้ key | สมาชิก 99, Snapshot 103, เพลง 112 (intl) |
| [Haneoka Guides](https://haneoka.com/en/guides/) | สูตรและตัวอย่างตัวเลข | บางหน้ายาวมาก อ่านได้ไม่ครบ |
| [Cassiopeia](https://github.com/haneoka-gakuen/cassiopeia) (MPL-2.0) | โค้ดตัดสินโน้ต ใช้ตรวจน้ำหนักโน้ตและตารางคอมโบ | ไม่มี Total Power หรือสกิล |
| [SPICA](https://spica.wiki/ournotes/en/) | ใช้ตรวจทาน | สมาชิก 92, Snapshot 96, เพลง 104 ไม่พบ API ที่มีเอกสาร |
| [เว็บทางการ](https://bdon.biligames.com/) | ไม่มีข้อมูลที่อ่านได้ | เนื้อหาโหลดด้วยสคริปต์ |

จำนวนที่ต่างกันระหว่าง Haneoka กับ SPICA ยังไม่ทราบสาเหตุ ตัวนำเข้าต้องไม่ถือว่าการ์ดที่ไม่มีวันวางจำหน่ายเป็นการ์ดที่ออกแล้ว

### เงื่อนไขการใช้งานที่กระทบโปรเจกต์

[Terms ของ Haneoka](https://haneoka.com/en/terms/) อนุญาตให้ใช้ API ที่มีเอกสารในระดับที่สมเหตุสมผล แต่จำกัดเป็นการใช้ส่วนตัวที่ไม่ใช่เชิงพาณิชย์ ห้ามทำฐานข้อมูลแข่ง และห้ามเผยแพร่ข้อมูลหรือภาพเกมซ้ำ ดังนั้น

- repo นี้เป็น public จึง**ไม่ commit ข้อมูลการ์ดหรือภาพ** (`/data/` อยู่ใน `.gitignore`)
- ผู้ใช้รันตัวนำเข้าบนเครื่องตัวเอง และมี import JSON/CSV กับแก้มือสำรอง
- ถ้าจะเปิดเว็บสาธารณะที่มีข้อมูลการ์ดครบ ควรขออนุญาต Haneoka ก่อน

## 2. กลไกที่ยืนยันได้

### Total Power: ทดสอบแล้ว (ส่วนโบนัส)

คิดแยกทีละคนทีละค่า (Performance, Technique, Visual) แล้วรวม 15 ค่า

1. **ฐาน** = ค่าการ์ดตามเลเวล + Training (0–10%) + Awakening (0–10%) + Character Rank
2. **โบนัส** = Snapshot, Type Link, Band Items, สีตรงเพลง, Specialty tag, Leader Skill

โบนัสทุกตัวคิดจากฐานเดียวกัน ไม่คูณทบกัน และปัดลงแยกทีละตัว

| ขั้น | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Awakening: สีตรงเพลง และ tag | 5% | 10% | 15% | 20% | 25% |
| Snapshot Limit Break: Type Link | 5% | 10% | 15% | 20% | 25% |

- Awakening กำหนดเลเวล Leader Skill และ Limit Break กำหนดเลเวลสกิล Snapshot
- เฉพาะคนตำแหน่งกลางที่ Leader Skill ทำงาน
- ค่าของ Snapshot เป็น**เปอร์เซ็นต์ของฐานสมาชิก** ไม่ใช่แต้มที่บวกตรงๆ

### คะแนนต่อโน้ต: ทดสอบแล้ว

    floor(3 × Power × (1 + 0.005 × (level − 5)) × น้ำหนักโน้ต × judgement × combo × GEKISO combo × สกิล × RUSH ÷ จำนวนโน้ตแปลงค่า)

- น้ำหนัก: โน้ตเต็ม 1, จุดกลาง slide และ trace 0.1
- Judgement: JUST 230%, PERFECT 100%, GREAT 80%, GOOD 50%, BAD/MISS 0%
- สกิลที่ทำงานพร้อมกันบวกเปอร์เซ็นต์กันก่อน
- โน้ตในจังหวะเดียวกันใช้คอมโบก่อนจังหวะนั้น

### ลำดับสกิล: มีแหล่งอ้างอิง

สกิลทำงานคนละหนึ่งครั้งใน 5 ช่วงเวลา ลำดับสุ่มใหม่ทุกเพลง มี 120 แบบ จึง**ไม่มีคะแนนเดียวที่แน่นอน** ตัวคำนวณต้องรายงานค่าเฉลี่ย ต่ำสุด และสูงสุด

### GEKISO: มีแหล่งอ้างอิง

มี 3 ช่วงต่อเพลง อันดับในช่วงกำหนดโบนัสของช่วงนั้น

| อันดับ | 1 ประเภท | 2 ประเภท | 3 ประเภท |
|---|---|---|---|
| 1 | +250% | +333% | +370% |
| 2 | +190% | +222% | +290% |
| 3 | +160% | +111% | +250% |
| 4–5 | +100% | +100% | +170% |

- **COMBO** วัดคอมโบสูงสุดในช่วง
- **JUST** วัดจำนวน JUST หน้าต่างปกติ ±2 ms
- **LUCK** วัดแต้มสุ่ม การสุ่มปกติเฉลี่ย 7.7 แต้มต่อครั้ง
- ผลขึ้นกับคู่แข่งในห้อง จึงบอกได้แค่ค่าคาดหวังภายใต้สมมติฐานที่ระบุ

## 3. จุดที่ต่างจากสเปกหรือแหล่งขัดกัน

1. **Snapshot วงเดียวกันไม่ได้ได้ผลสองเท่าเสมอไป** SPICA บอกว่าสองเท่า แต่ JUST Timing Support ที่ Haneoka ยกมาคือ +200% กับ +300% ต้องอ่านค่าจากข้อมูลสกิลแต่ละตัว
2. **Snapshot ไม่บังคับ** ทีมใส่ได้ 0–5 ใบ schema จึงให้ว่างได้
3. **ตัวละครซ้ำในทีมไม่ได้** ตาม Haneoka ส่วน SPICA ไม่ได้ระบุ
4. **ห้ามใช้ Power แทนคะแนน** Haneoka รายงานว่าการเลือกตามคะแนนดีกว่าเลือกตาม Power เฉลี่ยราว 968,000 แต้มต่อเพลงใน 103 ชาร์ต EXPERT

## 4. ยังไม่ทราบหรือยังไม่ตรวจ

| เรื่อง | ต้องทำอะไร |
|---|---|
| ค่าฐานในเกมจริง | สูตรตรงกับตัวอย่างของ Haneoka แล้ว เหลือเทียบกับในเกม |
| ความคลาดเคลื่อน ±1 จาก float | เกมเก็บบางค่าเป็น single-precision ส่วนโค้ดเราใช้จำนวนเต็ม |
| `effectType` ที่ยังไม่พบ และความหมายของ `conditionGroup` | อ่านข้อมูลสกิลทั้งหมดตอนนำเข้า ทราบความหมายแล้ว 19 รหัส ดู [ARCHITECTURE.md](ARCHITECTURE.md) |
| ช่วงเวลาสกิลที่ซ้อนกัน | อ่านไกด์ส่วนที่เหลือและเทียบคะแนนจริง |
| ข้อมูลการ์ดทั้งหมด | มีตัวนำเข้าแล้ว ดู [ARCHITECTURE.md](ARCHITECTURE.md) |
| rate limit ของ API | ไม่พบในเอกสาร ตัวนำเข้าควรดึงช้าๆ และเก็บ cache |

## 5. การตัดสินใจใน schema

ดู `prisma/schema.prisma` และรายละเอียดใน [ARCHITECTURE.md](ARCHITECTURE.md)

- แยก Global กับ JP ด้วย `region + gameId`
- ข้อมูลการ์ดแยกจากเลเวลของผู้เล่น
- `LeaderSkills`, `MemberSkills`, `SnapshotSkills` ในสเปกรวมเป็น `Skill` ตารางเดียวแยกด้วย `kind` เพราะรูปแบบข้อมูลเหมือนกัน
- ทุกการ์ด สกิล และเพลงผูกกับ `DataSource` และค่าที่ไม่ทราบเป็น `null`
- `VerifiedScore` แยกจาก `OptimizationResult` คะแนนจริงกับคะแนนประมาณจึงไม่ปนกัน
- foreign key พก `region` ไปด้วย ฐานข้อมูลจึงกันการอ้างข้ามภูมิภาคเอง
- `provenOptimal` เป็น `true` ได้เมื่อค้นหาจบและพิสูจน์ครบแล้วเท่านั้น

## 6. แหล่งอ้างอิงรายหัวข้อ

- Power: https://haneoka.com/en/guides/power/
- คะแนนโน้ต: https://haneoka.com/en/guides/note-score/
- Leader: https://haneoka.com/en/guides/leader/
- Training และ Awakening: https://haneoka.com/en/guides/member-training/
- Limit Break: https://haneoka.com/en/guides/snapshot-limits/
- ลำดับสกิล: https://haneoka.com/en/guides/skill-order/
- อันดับ GEKISO: https://haneoka.com/en/guides/gekiso-ranking/
- JUST: https://haneoka.com/en/guides/just-notes/
- LUCK: https://haneoka.com/en/guides/luck-rush/
- วิธีค้นหาทีม: https://haneoka.com/en/guides/team-builder-is-all-you-need/
- รหัสเอฟเฟกต์: resource `skills`, `leader-skills`, `support-skills`, `gekisou-skills`, `gekisou-support-skills` ใน https://haneoka.org/api/v1/catalog?server=intl
- การจัดทีมจาก SPICA: https://spica.wiki/ournotes/en/formation
