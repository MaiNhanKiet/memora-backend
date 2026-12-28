import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BLANK_REASONS,
  type BlankVersion as WireVersion,
  type DesignRequest,
  type ShapeMessageRequest,
  type ShapeTalk as WireTalk,
} from '@app/contracts';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import {
  STUDIO_CATALOG,
  type StudioCatalogReader,
} from '../../shared/application/studio-catalog.port';
import { vietnamDate } from '../../shared/domain/vietnam-day';
import { blankRefusal } from '../domain/blank-refusal';
import {
  continueTalk,
  readyPrompt,
  type ShapeAnalysis,
  type ShapeMessage,
  type ShapeTalk,
} from '../domain/shape-talk';
import { AI_BLANKS, type AiBlanks } from './ai-blanks.port';
import {
  BLANK_DESIGNS,
  type BlankDesign,
  type BlankDesigns,
} from './blank-designs.port';
import { designRefused, outage, refused, requireAi } from './blank-errors';
import { requireDesign } from './blank-lookup';
import {
  BLANK_GENERATIONS,
  SHAPE_TALKS,
  type BlankGenerations,
  type ShapeTalks,
} from './blank-stores.port';
import { readShapeMessage } from './shape-input';

/** Each one asks the analyzer again, with the message that came first. */
const SAVE_TRIES = 3;

@Injectable()
export class ShapeTalkUseCases {
  private readonly logger = new Logger(ShapeTalkUseCases.name);

  constructor(
    @Inject(AI_BLANKS) private readonly ai: AiBlanks | undefined,
    @Inject(BLANK_DESIGNS) private readonly designs: BlankDesigns,
    @Inject(SHAPE_TALKS) private readonly talks: ShapeTalks,
    @Inject(BLANK_GENERATIONS) private readonly generations: BlankGenerations,
    @Inject(STUDIO_CATALOG) private readonly catalog: StudioCatalogReader,
    private readonly settings: PlatformSettings,
  ) {}

  async get({ actor, designId }: DesignRequest): Promise<WireTalk> {
    const { customerId } = requireSignedInCustomer(actor);
    const found = await requireDesign(this.designs, customerId, designId);
    const talk = await this.talks.find(found.design.id);
    return this.show(customerId, found, talk);
  }

  async send(request: ShapeMessageRequest): Promise<WireTalk> {
    const { customerId } = requireSignedInCustomer(request.actor);
    const ai = requireAi(this.ai);
    const message = readShapeMessage(request);
    const found = await requireDesign(
      this.designs,
      customerId,
      request.designId,
    );
    const refusal = blankRefusal(found.design);
    if (refusal) throw designRefused(refusal);

    const designId = found.design.id;
    for (let tries = 0; tries < SAVE_TRIES; tries += 1) {
      const talk = await this.talks.find(designId);
      const next = continueTalk(
        talk,
        message,
        await this.analyze(ai, message, talk),
      );
      if (await this.talks.save(designId, next, talk?.rev)) {
        return this.show(customerId, found, next);
      }
    }
    throw refused(BLANK_REASONS.TALK_BUSY);
  }

  private async analyze(
    ai: AiBlanks,
    message: ShapeMessage,
    talk: ShapeTalk | undefined,
  ): Promise<ShapeAnalysis> {
    let analysis: Awaited<ReturnType<AiBlanks['analyzer']['analyze']>>;
    try {
      analysis = await ai.analyzer.analyze(message, talk);
    } catch (error: unknown) {
      this.logger.warn(`The shape was not analyzed (${codeOf(error)})`);
      throw outage(BLANK_REASONS.TRY_AGAIN);
    }
    if (analysis === 'REFUSED') throw refused(BLANK_REASONS.SHAPE_REFUSED);
    if (analysis === 'INVALID') throw refused(BLANK_REASONS.DATA_INVALID);
    return analysis;
  }

  private async show(
    customerId: string,
    { design, versions }: BlankDesign,
    talk: Omit<ShapeTalk, 'rev'> | undefined,
  ): Promise<WireTalk> {
    const [left, shown] = await Promise.all([
      this.left(customerId, design.id, versions.length),
      this.showVersions(versions),
    ]);
    const analysis = talk?.analysis;
    return {
      status: analysis?.status,
      history: [...(talk?.history ?? [])],
      reply: analysis?.reply,
      notice: analysis?.notice,
      questions: [...(analysis?.questions ?? [])],
      summary: analysis?.summary,
      meshyPrompt: readyPrompt(talk),
      generationsLeft: left,
      versions: shown,
    };
  }

  private async left(customerId: string, designId: string, finished: number) {
    const [ofDesign, ofDay, attempt, today] = await Promise.all([
      this.settings.get('ai_generation_design_limit'),
      this.settings.get('ai_generation_daily_limit'),
      this.generations.find(designId),
      this.generations.startedOn(customerId, vietnamDate(new Date())),
    ]);
    const running = attempt?.state === 'RUNNING' ? 1 : 0;
    return {
      design: Math.max(0, ofDesign - finished - running),
      today: Math.max(0, ofDay - today),
    };
  }

  private async showVersions(
    versions: BlankDesign['versions'],
  ): Promise<WireVersion[]> {
    const links = new AssetLinks();
    const shown = versions.map(({ glbAssetId, createdAt }) => ({
      createdAt,
      link: links.to(glbAssetId),
    }));
    await this.catalog.attachModelUrls(links.all);
    return shown.map(({ createdAt, link }) => ({
      glbAssetId: link.assetId,
      url: link.url,
      createdAt,
    }));
  }
}
