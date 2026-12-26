// ═══════════════════════════════════════════════════════════════
//  CHROMAVORE 4.0 — EXPERIENCE SYSTEM & SKILL TREE ENGINE
// ═══════════════════════════════════════════════════════════════

import { profileManager } from './ProfileManager';
import { sounds } from '../audio/SoundManager';
import { particles } from './ParticleSystem';
import { wobbleBanner } from '../graphics/WobbleBanner';
import { SINGULARITY_TRIGGER_STREAK } from '../config/constants';

export interface LevelUpEvent {
  newLevel: number;
  skillPointsAwarded: number;
  consecutiveStreak: number;
  surgeActive: boolean;
}

export type { SkillNode } from '../config/skillTree';
export { SKILL_TREE_BRANCHES, SKILL_NODES } from '../config/skillTree';
import { SKILL_NODES } from '../config/skillTree';

class ExperienceSystem {
  public consecutiveLevelUpsInLife: number = 0;
  public recentLevelUpBannerTimer: number = 0;
  public lastLevelUpInfo: LevelUpEvent | null = null;
  public onSkillUnlockedCallback?: (skillId: string) => void;

  /**
   * Progressive RPG Account Level Curve (v5.11.0):
   * Early levels are fast and rewarding (level 1->2 in run 1 with ~185 XP),
   * smoothly scaling with sub-linear power to reward deep play and combos.
   */
  public getXpRequiredForLevel(level: number): number {
    if (level < 1) return 185;
    if (level >= 100) return Infinity; // Max level reached!
    return Math.floor(120 + 65 * Math.pow(level, 1.35));
  }

  /**
   * Dynamic Chromamancer Max Mana Pool:
   * 1. Base 100 Mana.
   * 2. Automatic RPG growth: +2.5 Max Mana per account level.
   * 3. Skill point investment: Aether Harvest (+10 MP/rank) & Chrono Tank (+5 MP/rank).
   */
  public getMaxMana(): number {
    const base = 100;
    const lvlBonus = (this.accountLevel - 1) * 2.5;
    const aetherRank = this.getSkillRank('super_frequency');
    const tankRank = this.getSkillRank('chrono_tank');
    const skillBonus = aetherRank * 10 + tankRank * 5;
    return Math.round(base + lvlBonus + skillBonus);
  }

  /**
   * Passive Mana Regeneration Rate:
   * Base 3.5 MP/s + RPG level scaling + Aether Harvest skill bonus.
   */
  public getManaRegenPerSecond(): number {
    const lvlBonus = (this.accountLevel - 1) * 0.08;
    const aetherBonus = (this.getAetherHarvestBonus() || 0) * 2.5;
    return 3.5 + lvlBonus + aetherBonus;
  }

  public get accountLevel(): number {
    return profileManager.profile.accountLevel || 1;
  }

  public get accountXp(): number {
    return profileManager.profile.accountXp || 0;
  }

  public get skillPoints(): number {
    return profileManager.profile.skillPoints || 0;
  }

  public getSkillRank(skillId: string): number {
    if (profileManager.gameMode !== 'custom') return 0;
    return profileManager.profile.skillUpgrades?.[skillId] || 0;
  }

  public onPlayerDeath() {
    this.consecutiveLevelUpsInLife = 0;
  }

  public update(dt: number) {
    if (this.recentLevelUpBannerTimer > 0) {
      this.recentLevelUpBannerTimer -= dt;
    }
  }

  public addXp(baseAmount: number, reason: string = ''): LevelUpEvent | null {
    // Mode Arcade: No XP progression, purely score and intra-game kills!
    if (profileManager.gameMode !== 'custom') return null;
    if (this.accountLevel >= 100) return null;

    // Apply 2x surge multiplier if leveled up consecutively in current life
    const surgeMultiplier = this.consecutiveLevelUpsInLife > 0 ? 2 : 1;
    const finalAmount = Math.round(baseAmount * surgeMultiplier * (1 + this.getAetherHarvestBonus()));

    profileManager.profile.accountXp = (profileManager.profile.accountXp || 0) + finalAmount;

    let leveledUp = false;
    let newLevel = this.accountLevel;
    let pointsAwarded = 0;

    let req = this.getXpRequiredForLevel(newLevel);
    while (profileManager.profile.accountXp >= req && newLevel < 100) {
      profileManager.profile.accountXp -= req;
      newLevel++;
      profileManager.profile.accountLevel = newLevel;
      profileManager.profile.skillPoints = (profileManager.profile.skillPoints || 0) + 1;
      pointsAwarded++;
      leveledUp = true;
      req = this.getXpRequiredForLevel(newLevel);
    }

    profileManager.saveProfile();

    if (leveledUp) {
      this.consecutiveLevelUpsInLife++;
      const isSurge = this.consecutiveLevelUpsInLife > 1;

      this.lastLevelUpInfo = {
        newLevel,
        skillPointsAwarded: pointsAwarded,
        consecutiveStreak: this.consecutiveLevelUpsInLife,
        surgeActive: isSurge
      };
      this.recentLevelUpBannerTimer = 3.6;

      // Audiovisual spectacle
      sounds.play('powerup');
      particles.flash(isSurge ? '#ffd700' : '#00ffff', 0.25);
      particles.shake(7, 0.28);

      const surgeLabel = isSurge ? ` (★ 2x XP SURGE STREAK x${this.consecutiveLevelUpsInLife}!)` : '';
      wobbleBanner.show(
        '▲ LEVEL UP ! ▲',
        `LEVEL ${newLevel}${surgeLabel}`,
        `+${pointsAwarded} SKILL POINT(S) & +1 LIFE RECOVERED !`,
        'powerup',
        isSurge ? '#ffd700' : '#00f0ff',
        3.5
      );

      return this.lastLevelUpInfo;
    }

    return null;
  }

  public isUltimateRevealed(skillId: string): boolean {
    const node = SKILL_NODES.find(n => n.id === skillId);
    if (!node || !node.isUltimate) return true;
    if (node.reqSkillId) {
      const parentNode = SKILL_NODES.find(n => n.id === node.reqSkillId);
      if (parentNode) {
        return this.getSkillRank(parentNode.id) >= parentNode.maxRank;
      }
    }
    const branchNodes = SKILL_NODES.filter(n => n.branch === node.branch && !n.isUltimate);
    return branchNodes.every(coreNode => this.getSkillRank(coreNode.id) >= coreNode.maxRank);
  }

  public canUpgradeSkill(skillId: string): { can: boolean; reason?: string } {
    if (profileManager.gameMode !== 'custom' || !profileManager.isChromamancerUnlocked()) {
      return { can: false, reason: 'The Skill Tree unlocks with the 16:9 Arena in Chromamancer' };
    }
    const node = SKILL_NODES.find(n => n.id === skillId);
    if (!node) return { can: false, reason: 'Unknown skill' };

    if (node.isUltimate && !this.isUltimateRevealed(skillId)) {
      return { can: false, reason: 'Branch ultimate: master the predecessor node first' };
    }

    const currentRank = this.getSkillRank(skillId);
    if (currentRank >= node.maxRank) return { can: false, reason: 'Maximum rank reached' };

    if (this.skillPoints < node.costPerRank) {
      return { can: false, reason: `Requires ${node.costPerRank} Skill Point(s)` };
    }

    if (node.reqSkillId) {
      const parentRank = this.getSkillRank(node.reqSkillId);
      if (parentRank === 0) {
        const parentNode = SKILL_NODES.find(n => n.id === node.reqSkillId);
        return { can: false, reason: `Requires ${parentNode?.name || node.reqSkillId}` };
      }
    }

    if (node.reqAccountLevel && this.accountLevel < node.reqAccountLevel) {
      return { can: false, reason: `Requires level ${node.reqAccountLevel}` };
    }

    return { can: true };
  }

  public upgradeSkill(skillId: string): boolean {
    const check = this.canUpgradeSkill(skillId);
    if (!check.can) return false;

    const node = SKILL_NODES.find(n => n.id === skillId)!;
    profileManager.profile.skillPoints -= node.costPerRank;
    if (!profileManager.profile.skillUpgrades) {
      profileManager.profile.skillUpgrades = {};
    }
    const newRank = (profileManager.profile.skillUpgrades[skillId] || 0) + 1;
    profileManager.profile.skillUpgrades[skillId] = newRank;
    profileManager.saveProfile();
    sounds.play('badge');

    if (this.onSkillUnlockedCallback) {
      this.onSkillUnlockedCallback(skillId);
    }
    return true;
  }

  public respecSkills() {
    if (profileManager.gameMode !== 'custom') return;
    let refund = 0;
    const upgrades = profileManager.profile.skillUpgrades || {};
    for (const [id, rank] of Object.entries(upgrades)) {
      const node = SKILL_NODES.find(n => n.id === id);
      if (node) {
        refund += (rank as number) * node.costPerRank;
      }
    }
    profileManager.profile.skillPoints += refund;
    profileManager.profile.skillUpgrades = {};
    profileManager.saveProfile();
    sounds.play('powerup');
  }

  // Multiplier helper getters
  public getDashCdReduction(): number {
    return this.getSkillRank('dash_reflex') * 0.12; // up to -60%
  }

  public getDashCharges(): number {
    return 1 + this.getSkillRank('multi_dash'); // 1 to 4 charges
  }

  public getNitroSpeedBonus(): number {
    return this.getSkillRank('hyper_nitro') * 0.10; // up to +40% speed
  }

  public getNitroTrailBonus(): number {
    return this.getSkillRank('hyper_nitro') * 0.5; // up to +2.0s trail life
  }

  public getPhaseIntangibilityDuration(): number {
    const rank = this.getSkillRank('phase_shift');
    return rank > 0 ? 0.35 + (rank - 1) * 0.18 : 0;
  }

  public getQuantumLaserRank(): number {
    return this.getSkillRank('quantum_laser');
  }

  public getChronoTankMultiplier(): number {
    return 1 + this.getSkillRank('chrono_tank') * 0.20; // up to +100% capacity
  }

  public getChronoDilationBonus(): number {
    const rank = this.getSkillRank('chrono_tank');
    return rank >= 4 ? 0.05 : 0; // extra slowdown for master ranks
  }

  public getEmpRadiusMultiplier(): number {
    return 1 + this.getSkillRank('emp_overcharge') * 0.25; // up to +100% radius
  }

  public getFreezeDurationBonus(): number {
    return this.getSkillRank('deep_freeze') * 1.2; // up to +3.6s stun
  }

  public getVectorSurgeMaxCran(): number {
    return this.getSkillRank('vector_surge'); // 0 to 4 crans
  }

  public getMagneticRadius(): number {
    const rank = this.getSkillRank('magnetic_core');
    if (rank === 0) return 0;
    return 1.8 + (rank - 1) * 1.2; // 1.8, 3.0, 4.2 tiles
  }

  public getAegisShieldsCount(): number {
    return this.getSkillRank('aegis_shield'); // 0 to 3 shields
  }

  public getKineticBastionRank(): number {
    return this.getSkillRank('kinetic_bastion');
  }

  public getPelletDurationBonus(): number {
    return this.getSkillRank('pellet_resonance') * 1.4; // up to +7.0s
  }

  public getGhostKillScoreMultiplier(): number {
    const rank = this.getSkillRank('pellet_resonance');
    return rank >= 4 ? 1.0 + (rank - 3) * 0.25 : 1.0;
  }

  public getTitanBreakerRank(): number {
    return this.getSkillRank('titan_breaker');
  }

  public getSuperItemFrequencyBonus(): number {
    return this.getAetherHarvestBonus();
  }

  public getAetherHarvestBonus(): number {
    return this.getSkillRank('super_frequency') * 0.15; // up to +60% XP (all sources) and dot score
  }

  public getSpellCooldownMultiplier(): number {
    return Math.max(0.68, 1.0 - this.getSkillRank('super_frequency') * 0.08); // up to -32% CD
  }

  public getSingularityDurationBonus(): number {
    return this.getSkillRank('singularity_mastery') >= 3 ? 5.0 : 0; // +5.0s at rank 3
  }

  public getComboGraceBonus(): number {
    return this.getSkillRank('singularity_mastery') * 0.4; // up to +1.2s combo hold
  }

  public getKillStreakGraceBonus(): number {
    return this.getSkillRank('singularity_mastery') * 0.4; // up to +1.2s between ghost kills
  }

  public getSingularityStreakTarget(tier: number = 0): number {
    return SINGULARITY_TRIGGER_STREAK + Math.max(0, tier) * 100;
  }

  public getSingularityNovaRank(): number {
    return this.getSkillRank('singularity_nova');
  }
}

export const experienceSystem = new ExperienceSystem();
