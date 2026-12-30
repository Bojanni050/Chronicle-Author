import React, { useMemo, useState } from 'react';
import {
  Edit3,
  FileText,
  Layers,
  ListOrdered,
  Music2,
  Plus,
  Power,
  Trash2,
} from 'lucide-react';
import { useEpub } from '../../context/EpubContext';
import { useTranslation } from '../../i18n/I18nContext';
import { MusicalProjectData } from '../../types/project';
import {
  addMusicalAct,
  addMusicalNumber,
  assignMusicalScene,
  createDefaultMusicalData,
  deleteMusicalAct,
  deleteMusicalNumber,
  updateMusicalAct,
  updateMusicalNumber,
} from '../../services/musical/musicalModel';
import './MusicalStudio.css';

export const MusicalStudio: React.FC = () => {
  const {
    book,
    musical,
    updateMusicalData,
    setActiveChapterId,
    setViewMode,
  } = useEpub();
  const { t } = useTranslation();
  const [newActTitle, setNewActTitle] = useState('');
  const [newNumberTitle, setNewNumberTitle] = useState('');
  const [newNumberSceneId, setNewNumberSceneId] = useState('');

  const chapters = useMemo(
    () => [...(book?.chapters || [])].sort((a, b) => a.order - b.order),
    [book]
  );
  const acts = useMemo(
    () => [...(musical?.acts || [])].sort((a, b) => a.order - b.order),
    [musical]
  );
  const numbers = useMemo(
    () => [...(musical?.numbers || [])].sort((a, b) => a.order - b.order),
    [musical]
  );
  const sceneById = useMemo(
    () => new Map((musical?.scenes || []).map(scene => [scene.id, scene])),
    [musical]
  );
  const actById = useMemo(
    () => new Map((musical?.acts || []).map(act => [act.id, act])),
    [musical]
  );

  if (!book) return null;

  const commit = (next: MusicalProjectData) => {
    if (musical && next !== musical) {
      updateMusicalData(next);
    }
  };

  const handleEnable = () => {
    if (musical) {
      updateMusicalData({ ...musical, enabled: true });
    } else {
      updateMusicalData(createDefaultMusicalData(book.chapters, t('musical.defaultAct')));
    }
  };

  const handleAddAct = (event: React.FormEvent) => {
    event.preventDefault();
    if (!musical || !newActTitle.trim()) return;
    const next = addMusicalAct(musical, newActTitle);
    commit(next);
    if (next !== musical) setNewActTitle('');
  };

  const handleAddNumber = (event: React.FormEvent) => {
    event.preventDefault();
    if (!musical || !newNumberTitle.trim()) return;
    const next = addMusicalNumber(
      musical,
      newNumberTitle,
      newNumberSceneId || null
    );
    commit(next);
    if (next !== musical) {
      setNewNumberTitle('');
      setNewNumberSceneId('');
    }
  };

  const isEnabled = Boolean(musical?.enabled);

  return (
    <div className="musical-studio" data-testid="musical-studio">
      <header className="musical-studio__header">
        <div className="musical-studio__heading">
          <span className="musical-studio__heading-icon"><Music2 size={24} /></span>
          <div>
            <h1>{t('musical.title')}</h1>
            <p>{t('musical.subtitle')}</p>
          </div>
        </div>
        {isEnabled && (
          <button
            type="button"
            className="btn btn-sm btn-ghost musical-disable-button"
            onClick={() => musical && updateMusicalData({ ...musical, enabled: false })}
          >
            <Power size={14} />
            <span>{t('musical.disable')}</span>
          </button>
        )}
      </header>

      {!isEnabled || !musical ? (
        <div className="musical-empty-state">
          <span className="musical-empty-state__icon"><Music2 size={42} strokeWidth={1.4} /></span>
          <h2>{musical ? t('musical.disabledTitle') : t('musical.emptyTitle')}</h2>
          <p>{musical ? t('musical.disabledDesc') : t('musical.emptyDesc')}</p>
          <button type="button" className="btn btn-primary" onClick={handleEnable}>
            <Power size={16} />
            <span>{t('musical.enable')}</span>
          </button>
        </div>
      ) : (
        <div className="musical-studio__grid">
          <section className="musical-panel musical-panel--acts" aria-label={t('musical.acts')}>
            <div className="musical-panel__header">
              <div className="musical-panel__title">
                <Layers size={17} />
                <h2>{t('musical.acts')}</h2>
                <span className="musical-count-badge">{acts.length}</span>
              </div>
            </div>
            <form className="musical-inline-form" onSubmit={handleAddAct}>
              <input
                className="musical-input"
                value={newActTitle}
                onChange={event => setNewActTitle(event.target.value)}
                placeholder={t('musical.actPlaceholder')}
                aria-label={t('musical.actPlaceholder')}
              />
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={!newActTitle.trim()}
              >
                <Plus size={14} />
                <span>{t('musical.addAct')}</span>
              </button>
            </form>
            <div className="musical-panel__content musical-act-list">
              {acts.length === 0 ? (
                <p className="musical-panel__empty">{t('musical.noActs')}</p>
              ) : acts.map((act, index) => {
                const sceneCount = musical.scenes.filter(scene => scene.actId === act.id).length;
                const numberCount = numbers.filter(number => {
                  const scene = number.sceneId ? sceneById.get(number.sceneId) : undefined;
                  return scene?.actId === act.id;
                }).length;
                return (
                  <article className="musical-act-card" key={act.id} data-testid={`musical-act-${act.id}`}>
                    <div className="musical-card__row">
                      <input
                        className="musical-title-input"
                        value={act.title}
                        aria-label={`${t('musical.actNameLabel')} ${index + 1}`}
                        onChange={event => commit(updateMusicalAct(musical, act.id, {
                          title: event.target.value,
                        }))}
                      />
                      <button
                        type="button"
                        className="musical-icon-button musical-icon-button--danger"
                        aria-label={`${t('common.delete')} ${act.title}`}
                        title={t('common.delete')}
                        onClick={() => {
                          if (window.confirm(t('musical.deleteActConfirm'))) {
                            commit(deleteMusicalAct(musical, act.id));
                          }
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <div className="musical-card__meta">
                      <span>{t(sceneCount === 1 ? 'musical.sceneCountSingle' : 'musical.sceneCount', { count: sceneCount })}</span>
                      <span>{t(numberCount === 1 ? 'musical.numberCountSingle' : 'musical.numberCount', { count: numberCount })}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="musical-panel musical-panel--scenes" aria-label={t('musical.scenes')}>
            <div className="musical-panel__header">
              <div className="musical-panel__title">
                <FileText size={17} />
                <h2>{t('musical.scenes')}</h2>
                <span className="musical-count-badge">{chapters.length}</span>
              </div>
            </div>
            <div className="musical-panel__content musical-scene-list">
              {chapters.length === 0 ? (
                <p className="musical-panel__empty">{t('musical.noScenes')}</p>
              ) : chapters.map((chapter, index) => {
                const scene = sceneById.get(chapter.id);
                return (
                  <article className="musical-scene-card" key={chapter.id} data-testid={`musical-scene-${chapter.id}`}>
                    <span className="musical-scene-card__index">{index + 1}</span>
                    <div className="musical-scene-card__copy">
                      <strong>{chapter.title}</strong>
                      <span>{t('musical.words', { count: chapter.wordCount || 0 })}</span>
                    </div>
                    <select
                      className="musical-select"
                      aria-label={t('musical.sceneActLabel', { scene: chapter.title })}
                      value={scene?.actId || ''}
                      onChange={event => commit(assignMusicalScene(
                        musical,
                        chapter.id,
                        event.target.value || null
                      ))}
                    >
                      <option value="">{t('musical.unassigned')}</option>
                      {acts.map(act => (
                        <option key={act.id} value={act.id}>{act.title}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="musical-icon-button"
                      aria-label={`${t('musical.editScene')}: ${chapter.title}`}
                      title={t('musical.editScene')}
                      onClick={() => {
                        setActiveChapterId(chapter.id);
                        setViewMode('editor');
                      }}
                    >
                      <Edit3 size={15} />
                    </button>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="musical-panel musical-panel--numbers" aria-label={t('musical.numbers')}>
            <div className="musical-panel__header">
              <div className="musical-panel__title">
                <ListOrdered size={17} />
                <h2>{t('musical.numbers')}</h2>
                <span className="musical-count-badge">{numbers.length}</span>
              </div>
            </div>
            <form className="musical-number-form" onSubmit={handleAddNumber}>
              <input
                className="musical-input"
                value={newNumberTitle}
                onChange={event => setNewNumberTitle(event.target.value)}
                placeholder={t('musical.numberPlaceholder')}
                aria-label={t('musical.numberPlaceholder')}
              />
              <select
                className="musical-select"
                aria-label={t('musical.numberSceneLabel', { number: t('musical.numbers') })}
                value={newNumberSceneId}
                onChange={event => setNewNumberSceneId(event.target.value)}
              >
                <option value="">{t('musical.unassigned')}</option>
                {chapters.map(chapter => (
                  <option key={chapter.id} value={chapter.id}>{chapter.title}</option>
                ))}
              </select>
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={!newNumberTitle.trim()}
              >
                <Plus size={14} />
                <span>{t('musical.addNumber')}</span>
              </button>
            </form>
            <div className="musical-panel__content musical-number-list">
              {numbers.length === 0 ? (
                <p className="musical-panel__empty">{t('musical.noNumbers')}</p>
              ) : numbers.map((number, index) => {
                const scene = number.sceneId ? sceneById.get(number.sceneId) : undefined;
                const act = scene?.actId ? actById.get(scene.actId) : undefined;
                return (
                  <article className="musical-number-card" key={number.id} data-testid={`musical-number-${number.id}`}>
                    <div className="musical-card__row">
                      <Music2 size={16} className="musical-number-card__icon" />
                      <input
                        className="musical-title-input"
                        value={number.title}
                        aria-label={`${t('musical.numberTitleLabel')} ${index + 1}`}
                        onChange={event => commit(updateMusicalNumber(musical, number.id, {
                          title: event.target.value,
                        }))}
                      />
                      <button
                        type="button"
                        className="musical-icon-button musical-icon-button--danger"
                        aria-label={`${t('common.delete')} ${number.title}`}
                        title={t('common.delete')}
                        onClick={() => {
                          if (window.confirm(t('musical.deleteNumberConfirm'))) {
                            commit(deleteMusicalNumber(musical, number.id));
                          }
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <div className="musical-number-card__links">
                      <select
                        className="musical-select"
                        aria-label={t('musical.numberSceneLabel', { number: number.title })}
                        value={number.sceneId || ''}
                        onChange={event => commit(updateMusicalNumber(musical, number.id, {
                          sceneId: event.target.value || null,
                        }))}
                      >
                        <option value="">{t('musical.unassigned')}</option>
                        {chapters.map(chapter => (
                          <option key={chapter.id} value={chapter.id}>{chapter.title}</option>
                        ))}
                      </select>
                      <span className="musical-act-badge">{act?.title || t('musical.unassigned')}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
