-- ==============================================================================
-- Migration: Quotation & BOQ Line-Item Catalog ("Items") + Quotation Files Store
-- Date: 2026-11-17
-- Fixes: PostgREST schema cache warning "Could not find the table 'public.Items'"
-- ==============================================================================

-- 1. Create public."Items" table for Quotation Builder & Civil BOQ Maker autocomplete
CREATE TABLE IF NOT EXISTS public."Items" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sr_no INTEGER,
  item_description TEXT NOT NULL,
  specifications TEXT DEFAULT '',
  manufacturer_brand TEXT DEFAULT '',
  unit TEXT NOT NULL DEFAULT 'Nos',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_items_sr_no ON public."Items" (sr_no ASC);
CREATE INDEX IF NOT EXISTS idx_items_description ON public."Items" (item_description);

ALTER TABLE public."Items" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable authenticated read for Items" ON public."Items";
CREATE POLICY "Enable authenticated read for Items" ON public."Items"
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Enable authenticated insert for Items" ON public."Items";
CREATE POLICY "Enable authenticated insert for Items" ON public."Items"
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Enable authenticated update for Items" ON public."Items";
CREATE POLICY "Enable authenticated update for Items" ON public."Items"
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Seed baseline Civil, Structural, Partition, Ceiling, Flooring & MEP BOQ items if empty
INSERT INTO public."Items" (sr_no, item_description, specifications, manufacturer_brand, unit)
SELECT v.sr_no, v.item_description, v.specifications, v.manufacturer_brand, v.unit
FROM (
  VALUES
    (1, 'Excavation for Foundation & Footings in All Soil Strata', 'Mechanical & manual excavation up to 1.5m depth including dressing sides, dewatering, and stacked disposal within 50m lead', 'Studio Civil Standard', 'cum'),
    (2, 'Plain Cement Concrete (PCC) M15 Grade Levelling Course', '1:2:4 volumetric / M15 design mix PCC 100mm thick consolidated with plate vibrator below footings & plinth beams', 'ACC / UltraTech', 'cum'),
    (3, 'Reinforced Cement Concrete (RCC) M25 / M30 Structural Frame', 'Ready Mix Concrete M25/M30 for columns, beams, and slabs including shuttering, needle compaction, and curing', 'ACC / UltraTech / Ambuja', 'cum'),
    (4, 'TMT Fe-500D Steel Reinforcement Supply, Cutting & Bending', 'High ductility thermo-mechanically treated steel bars tied with 18G GI binding wire as per structural bar bending schedule', 'Tata Tiscon / JSW / SAIL', 'MT'),
    (5, 'AAC Block / Solid Masonry Partition Wall Construction', '200mm / 100mm thick autoclaved aerated concrete blocks laid with polymer-modified block jointing mortar', 'Siporex / Magicrete / Ultratech', 'Sq.ft'),
    (6, 'Internal Cement Sand Plaster (12mm & 15mm Thick)', '1:4 cement plaster finished with steel trowel smooth finish, chicken mesh at RCC-masonry junctions', 'ACC / Birla', 'Sq.ft'),
    (7, 'Supply & Installation of Modular Acoustic Glass Partition System', '12mm toughened clear glass with anodized aluminum slim profile (100mm x 45mm), EPDM gaskets, and acoustic sealant', 'Saint-Gobain / Dorma', 'Sq.ft'),
    (8, 'Gypsum Board False Ceiling with Acoustic Mineral Fiber Grid', '12.5mm Gypboard with GI perimeter channels, intermediate channels, and 600x600mm mineral fiber acoustic tiles', 'Saint-Gobain Gyproc / Armstrong', 'Sq.ft'),
    (9, 'Vitrified Heavy-Duty Double Charge Flooring Tiles', '800x800mm anti-skid matte finish tiles laid with polymer-modified tile adhesive and epoxy grouting', 'Kajaria / Somany', 'Sq.ft'),
    (10, 'Executive Cabin & Workstation Custom Laminate Furniture', '18mm BWP marine plywood carcass finished with 1.0mm textured laminate, PVC edge banding, and soft-close channels', 'Greenply / Merino / Hettich', 'Nos'),
    (11, 'Low-VOC Royal Matte Acrylic Interior Emulsion Painting', '2 coats Birla white putty, 1 coat primer, and 2 coats premium low-VOC washable acrylic emulsion', 'Asian Paints / Berger', 'Sq.ft'),
    (12, 'Modular Electrical Point Wiring, DB & Concealed Conduiting', 'FRLS copper cabling in heavy-gauge PVC conduits with modular switches, MCB distribution board, and earthing', 'Polycab / Schneider / Legrand', 'Point'),
    (13, 'Concealed UPVC / CPVC Plumbing & Sanitary Fixture Installation', 'Astral CPVC hot/cold lines tested at 10 kg/cm2 pressure with concealed cisterns and chrome-plated brass fittings', 'Astral / Kohler / Jaquar', 'Point'),
    (14, 'Two-Coat Elastomeric Terrace & Wet-Area Waterproofing', '2-component acrylic polymer modified cementitious coating with fiber mesh reinforcement and 72-hour ponding test', 'Dr. Fixit / Fosroc / Sika', 'Sq.ft')
) AS v(sr_no, item_description, specifications, manufacturer_brand, unit)
WHERE NOT EXISTS (SELECT 1 FROM public."Items");

-- 2. Ensure public.quotation_files table exists for saved quotations & Civil BOQs
CREATE TABLE IF NOT EXISTS public.quotation_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  file_name TEXT,
  file_path TEXT UNIQUE,
  file_url TEXT,
  file_size_bytes BIGINT DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quotation_files_created_at ON public.quotation_files (created_at DESC);

ALTER TABLE public.quotation_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable authenticated access for quotation_files" ON public.quotation_files;
CREATE POLICY "Enable authenticated access for quotation_files" ON public.quotation_files
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 3. Ensure quotation-files Storage Bucket exists with authenticated access
INSERT INTO storage.buckets (id, name, public)
VALUES ('quotation-files', 'quotation-files', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Authenticated users can manage quotation-files" ON storage.objects;
CREATE POLICY "Authenticated users can manage quotation-files" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'quotation-files')
  WITH CHECK (bucket_id = 'quotation-files');

-- 4. Refresh PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
