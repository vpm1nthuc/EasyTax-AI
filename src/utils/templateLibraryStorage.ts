import { AccountingTemplateDefinition, TemplateVariableMapping } from '../types/templateLibrary';
import { DEFAULT_ACCOUNTING_TEMPLATES } from '../data/defaultTemplates';

const STORAGE_KEY = 'kede_accounting_templates_v1';
let inMemoryTemplates: AccountingTemplateDefinition[] | null = null;

export function getAllTemplates(): AccountingTemplateDefinition[] {
  if (typeof window === 'undefined') {
    if (!inMemoryTemplates) {
      inMemoryTemplates = [...DEFAULT_ACCOUNTING_TEMPLATES];
    }
    return inMemoryTemplates;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_ACCOUNTING_TEMPLATES));
      return DEFAULT_ACCOUNTING_TEMPLATES;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch (e) {
    console.error('Failed to load templates from localStorage:', e);
  }
  return DEFAULT_ACCOUNTING_TEMPLATES;
}

export function getActiveReviewedTemplates(): AccountingTemplateDefinition[] {
  return getAllTemplates().filter(
    (tpl) => tpl.isActive && tpl.reviewStatus === 'reviewed' && tpl.isConfigured
  );
}

export function getTemplateById(id: string): AccountingTemplateDefinition | undefined {
  return getAllTemplates().find((tpl) => tpl.templateId === id);
}

export function saveTemplate(template: AccountingTemplateDefinition): void {
  const current = getAllTemplates();
  const index = current.findIndex((tpl) => tpl.templateId === template.templateId);
  if (index >= 0) {
    current[index] = template;
  } else {
    current.push(template);
  }

  if (typeof window === 'undefined') {
    inMemoryTemplates = current;
    return;
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch (e) {
    console.error('Failed to save template to localStorage:', e);
  }
}

export function toggleTemplateActive(templateId: string, isActive: boolean): void {
  const current = getAllTemplates();
  const target = current.find((tpl) => tpl.templateId === templateId);
  if (!target) {
    throw new Error(`Không tìm thấy biểu mẫu có ID: ${templateId}`);
  }

  // Only allow activating if reviewed and has required legal metadata
  if (isActive) {
    if (target.reviewStatus !== 'reviewed' || !target.sourceTitle || !target.sourceUrl || !target.effectiveFrom) {
      throw new Error('Mẫu sổ cần có đầy đủ nguồn pháp lý, đường dẫn tra cứu, ngày hiệu lực và được đánh dấu "Đã rà soát" trước khi kích hoạt.');
    }
  }
  target.isActive = isActive;

  if (typeof window === 'undefined') {
    inMemoryTemplates = current;
    return;
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch (e) {
    console.error('Failed to update template state:', e);
  }
}

export function updateTemplateVariableMapping(
  templateId: string,
  mapping: Partial<TemplateVariableMapping>
): void {
  const current = getAllTemplates();
  const target = current.find((tpl) => tpl.templateId === templateId);
  if (target) {
    target.variableMapping = {
      ...(target.variableMapping || {
        businessNamePlaceholder: '{ten_ho_kinh_doanh}',
        taxCodePlaceholder: '{ma_so_thue}',
        addressPlaceholder: '{dia_chi}',
        businessLocationPlaceholder: '{dia_diem_kd}',
        reportingPeriodPlaceholder: '{ky_ke_khai}',
        creationDatePlaceholder: '{ngay_lap_so}',
        representativePlaceholder: '{nguoi_dai_dien}',
      }),
      ...mapping,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    } catch (e) {
      console.error('Failed to update variable mapping:', e);
    }
  }
}

export function resetToDefaultTemplates(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_ACCOUNTING_TEMPLATES));
  } catch (e) {
    console.error('Failed to reset templates:', e);
  }
}
