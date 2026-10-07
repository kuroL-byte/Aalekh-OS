'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import {
  Layers,
  Clock,
  ShieldAlert,
  ArrowRight,
} from 'lucide-react';

interface Project {
  id: string;
  project_code: string;
  project_name: string;
  client_name: string;
  total_budget: number;
  current_stage: string;
  created_at: string;
}

interface Blocker {
  id: string;
  title: string;
  priority: string;
  description: string;
  project_id: string;
  created_at: string;
}

const PIPELINE_STAGES = [
  'STAGE_01_LEAD_INTAKE',
  'STAGE_02_SITE_MEASUREMENT',
  'STAGE_03_CONCEPT_DESIGN',
  'STAGE_04_3D_VISUALIZATION',
  'STAGE_05_WORKING_DRAWINGS',
  'STAGE_06_MATERIAL_SELECTION',
  'STAGE_07_BOQ_CALCULATION',
  'STAGE_08_CLIENT_SIGN_OFF',
  'STAGE_09_PROCUREMENT',
  'STAGE_10_VENDOR_ALLOCATION',
  'STAGE_11_SITE_EXECUTION',
  'STAGE_12_QUALITY_AUDIT',
  'STAGE_13_SNAGGING',
  'STAGE_14_DEEP_CLEANING',
  'STAGE_15_FINAL_HANDOVER',
  'STAGE_16_POST_OCCUPANCY',
];

/*
|--------------------------------------------------------------------------
| STATUS COLORS
|--------------------------------------------------------------------------
*/

const getPriorityStyle = (priority: string) => {
  const normalized = priority?.toLowerCase();

  switch (normalized) {
    case 'critical':
      return {
        badge:
          'bg-red-50 text-red-700 border-red-200',
        dot:
          'bg-red-600',
        border:
          'border-red-200',
      };

    case 'important':
      return {
        badge:
          'bg-green-50 text-green-700 border-green-200',
        dot:
          'bg-green-600',
        border:
          'border-green-200',
      };

    case 'urgent':
      return {
        badge:
          'bg-orange-50 text-orange-700 border-orange-200',
        dot:
          'bg-orange-600',
        border:
          'border-orange-200',
      };

    default:
      return {
        badge:
          'bg-gray-100 text-gray-600 border-gray-200',
        dot:
          'bg-gray-500',
        border:
          'border-gray-200',
      };
  }
};

export default function CEOCockpitPipeline() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [blockers, setBlockers] = useState<Blocker[]>([]);
  const [loading, setLoading] = useState(true);

  const supabase = createClient();

  useEffect(() => {
    async function fetchDashboardData() {
      setLoading(true);

      const [projectsRes, blockersRes] = await Promise.all([
        supabase
          .from('projects')
          .select('*')
          .order('created_at', { ascending: false }),

        supabase
          .from('blocker_alerts')
          .select('*')
          .order('created_at', { ascending: false }),
      ]);

      if (projectsRes.data) {
        setProjects(projectsRes.data);
      }

      if (blockersRes.data) {
        setBlockers(blockersRes.data);
      }

      setLoading(false);
    }

    fetchDashboardData();
  }, []);

  const formatStageName = (stage: string) => {
    return stage
      .replace('STAGE_', '')
      .replace(/_/g, ' ')
      .replace(/^\d+\s/, '');
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amount || 0);
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-gray-900 p-4 md:p-6">

      {/* =========================================================
          HEADER
      ========================================================= */}

      <div className="
        flex
        flex-col
        lg:flex-row
        lg:items-center
        lg:justify-between
        gap-6
        mb-8
        pb-5
        border-b
        border-gray-200
      ">

        <div className="flex items-center gap-3">

          <div className="
            p-3
            bg-white
            border
            border-gray-200
            rounded-xl
            text-gray-800
            shadow-sm
          ">
            <Layers className="w-8 h-8" />
          </div>

          <div>
            <h1 className="
              text-2xl
              font-bold
              text-gray-900
              tracking-tight
            ">
              CEO Control Cockpit
            </h1>

            <p className="text-xs text-gray-500 mt-1">
              16-Stage Relational Project Pipeline
            </p>
          </div>

        </div>


        {/* =====================================================
            HEADER METRICS
        ===================================================== */}

        <div className="flex items-center gap-8">

          <div className="text-right">
            <p className="
              text-xs
              text-gray-500
              uppercase
              font-semibold
            ">
              Active Projects
            </p>

            <p className="
              text-2xl
              font-bold
              text-gray-900
            ">
              {projects.length}
            </p>
          </div>


          <div className="h-10 w-px bg-gray-200" />


          <div className="text-right">
            <p className="
              text-xs
              text-gray-500
              uppercase
              font-semibold
            ">
              Active L1 Blockers
            </p>

            <p className="
              text-2xl
              font-bold
              text-red-600
            ">
              {blockers.length}
            </p>
          </div>

        </div>

      </div>


      {/* =========================================================
          STATUS LEGEND
      ========================================================= */}

      <div className="
        flex
        flex-wrap
        items-center
        gap-3
        mb-6
      ">

        <span className="
          text-xs
          font-semibold
          uppercase
          tracking-wider
          text-gray-500
          mr-2
        ">
          Priority
        </span>


        <div className="
          flex
          items-center
          gap-2
          px-3
          py-1.5
          rounded-full
          bg-red-50
          border
          border-red-200
          text-xs
          font-semibold
          text-red-700
        ">
          <span className="w-2 h-2 rounded-full bg-red-600" />
          Critical
        </div>


        <div className="
          flex
          items-center
          gap-2
          px-3
          py-1.5
          rounded-full
          bg-green-50
          border
          border-green-200
          text-xs
          font-semibold
          text-green-700
        ">
          <span className="w-2 h-2 rounded-full bg-green-600" />
          Important
        </div>


        <div className="
          flex
          items-center
          gap-2
          px-3
          py-1.5
          rounded-full
          bg-orange-50
          border
          border-orange-200
          text-xs
          font-semibold
          text-orange-700
        ">
          <span className="w-2 h-2 rounded-full bg-orange-600" />
          Urgent
        </div>


        <div className="
          flex
          items-center
          gap-2
          px-3
          py-1.5
          rounded-full
          bg-gray-100
          border
          border-gray-200
          text-xs
          font-semibold
          text-gray-600
        ">
          <span className="w-2 h-2 rounded-full bg-gray-500" />
          Other
        </div>

      </div>


      {/* =========================================================
          CRITICAL BLOCKERS
      ========================================================= */}

      {blockers.length > 0 && (

        <div className="
          mb-8
          p-4
          bg-red-50
          border
          border-red-200
          rounded-xl
        ">

          <div className="
            flex
            items-center
            gap-2
            mb-4
            text-red-700
            font-bold
            text-sm
            uppercase
            tracking-wider
          ">
            <ShieldAlert className="w-5 h-5" />
            Critical Site Blockers Require Approval
          </div>


          <div className="
            grid
            grid-cols-1
            md:grid-cols-2
            xl:grid-cols-3
            gap-3
          ">

            {blockers.map((blocker) => {

              const priorityStyle =
                getPriorityStyle(blocker.priority);

              return (
                <div
                  key={blocker.id}
                  className={`
                    bg-white
                    border
                    ${priorityStyle.border}
                    rounded-lg
                    p-4
                    text-xs
                    shadow-sm
                  `}
                >

                  <div className="
                    flex
                    justify-between
                    items-start
                    gap-3
                    mb-2
                  ">

                    <div className="
                      font-semibold
                      text-gray-900
                    ">
                      {blocker.title}
                    </div>


                    <span
                      className={`
                        shrink-0
                        px-2
                        py-1
                        rounded-md
                        border
                        text-[10px]
                        font-bold
                        uppercase
                        ${priorityStyle.badge}
                      `}
                    >
                      {blocker.priority}
                    </span>

                  </div>


                  <p className="text-gray-500 leading-relaxed">
                    {blocker.description}
                  </p>

                </div>
              );
            })}

          </div>
        </div>
      )}


      {/* =========================================================
          PIPELINE
      ========================================================= */}

      {loading ? (

        <div className="
          flex
          items-center
          justify-center
          py-20
          text-gray-500
        ">
          <Clock className="w-6 h-6 animate-spin mr-2" />
          Loading Project Pipeline...
        </div>

      ) : (

        <div className="space-y-4">

          <div className="
            grid
            grid-cols-1
            sm:grid-cols-2
            lg:grid-cols-3
            xl:grid-cols-4
            2xl:grid-cols-6
            gap-4
          ">

            {PIPELINE_STAGES.map((stageKey, idx) => {

              const stageProjects = projects.filter(
                (p) => p.current_stage === stageKey
              );

              const stageNum = String(idx + 1).padStart(2, '0');

              const isLastStage =
                idx === PIPELINE_STAGES.length - 1;

              return (

                <div
                  key={stageKey}
                  className="
                    relative
                    min-h-65
                    bg-white
                    border
                    border-gray-200
                    rounded-xl
                    p-4
                    flex
                    flex-col
                    shadow-sm
                    transition-all
                    duration-200
                    hover:shadow-md
                    hover:border-gray-300
                  "
                >

                  {/* =================================================
                      STAGE HEADER
                  ================================================= */}

                  <div className="
                    flex
                    items-center
                    justify-between
                    pb-3
                    mb-3
                    border-b
                    border-gray-100
                  ">

                    <span className="
                      text-[10px]
                      font-mono
                      font-bold
                      px-2
                      py-1
                      rounded-md
                      bg-gray-100
                      text-gray-600
                      border
                      border-gray-200
                    ">
                      STAGE {stageNum}
                    </span>


                    <span className="
                      text-xs
                      text-gray-500
                      font-semibold
                    ">
                      {stageProjects.length}
                    </span>

                  </div>


                  {/* =================================================
                      STAGE NAME
                  ================================================= */}

                  <h3 className="
                    text-xs
                    font-bold
                    text-gray-800
                    uppercase
                    tracking-wider
                    leading-relaxed
                    mb-4
                  ">
                    {formatStageName(stageKey)}
                  </h3>


                  {/* =================================================
                      PROJECTS
                  ================================================= */}

                  <div className="space-y-2 flex-1">

                    {stageProjects.length === 0 ? (

                      <div className="
                        h-full
                        min-h-25
                        flex
                        items-center
                        justify-center
                        p-3
                        border
                        border-dashed
                        border-gray-200
                        rounded-lg
                        text-center
                        text-xs
                        text-gray-400
                      ">
                        No Active Projects
                      </div>

                    ) : (

                      stageProjects.map((prj) => (

                        <div
                          key={prj.id}
                          className="
                            group
                            bg-gray-50
                            border
                            border-gray-200
                            hover:border-gray-300
                            hover:bg-white
                            transition-all
                            rounded-lg
                            p-3
                            text-xs
                            shadow-sm
                            cursor-pointer
                          "
                        >

                          <div className="
                            font-mono
                            text-[10px]
                            text-gray-500
                            mb-1
                          ">
                            {prj.project_code}
                          </div>


                          <div className="
                            font-bold
                            text-gray-900
                            text-sm
                            mb-1
                            truncate
                          ">
                            {prj.project_name}
                          </div>


                          <div className="
                            text-gray-500
                            mb-2
                            truncate
                          ">
                            {prj.client_name || 'Client N/A'}
                          </div>


                          <div className="
                            flex
                            items-center
                            justify-between
                            pt-2
                            border-t
                            border-gray-200
                          ">

                            <span className="
                              text-[10px]
                              text-gray-400
                            ">
                              BUDGET
                            </span>


                            <span className="
                              text-gray-800
                              font-mono
                              font-bold
                            ">
                              {formatCurrency(prj.total_budget)}
                            </span>

                          </div>

                        </div>

                      ))
                    )}

                  </div>


                  {/* =================================================
                      FLOW INDICATOR
                  ================================================= */}

                  {!isLastStage && (

                    <div className="
                      hidden
                      2xl:flex
                      absolute
                      -right-3
                      top-1/2
                      -translate-y-1/2
                      z-10
                      w-6
                      h-6
                      items-center
                      justify-center
                      rounded-full
                      bg-white
                      border
                      border-gray-200
                      text-gray-400
                      shadow-sm
                    ">
                      <ArrowRight className="w-3 h-3" />
                    </div>

                  )}

                </div>
              );
            })}

          </div>

        </div>
      )}

    </div>
  );
}
