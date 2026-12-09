import {
  activatePreviewMatch,
  clearPreviewHighlights,
  highlightPreviewMatches,
} from '@/helper/previewSearch'
import { useCommandStore } from '@/stores'
import { useCallback, useEffect, useRef, useState, type FC } from 'react'
import { useTranslation } from 'react-i18next'
import styled from 'styled-components'
import { MfIconButton } from '../../../ui-v2/Button'

interface PreviewFindBarProps {
  activeId?: string | null
  initialQuery?: string
  initialQueryNonce?: number
  onDismiss: () => void
}

const Bar = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
`

const SearchInput = styled.input`
  flex: 1 1 220px;
  min-width: 160px;
  max-width: 360px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.borderColor};
  background: ${({ theme }) => theme.bgColor};
  color: ${({ theme }) => theme.primaryFontColor};
  font-size: 0.84rem;
  outline: none;

  &:focus {
    border-color: ${({ theme }) => theme.accentColor};
  }
`

const Counter = styled.span`
  min-width: 68px;
  font-size: 0.78rem;
  color: ${({ theme }) => theme.labelFontColor};
  font-variant-numeric: tabular-nums;
  text-align: center;
`

const CaseToggle = styled.button<{ $active: boolean }>`
  height: 26px;
  padding: 0 7px;
  border-radius: 5px;
  border: 1px solid
    ${({ theme, $active }) => ($active ? theme.accentColor : theme.borderColor)};
  background: ${({ theme, $active }) =>
    $active ? theme.accentColorFocused : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? theme.primaryFontColor : theme.labelFontColor};
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
`

const getActivePreviewRoot = (): HTMLElement | null =>
  document.querySelector(
    '[data-mdviewy-active-editor="true"] [data-testid="github-markdown-preview"]',
  ) as HTMLElement | null

const getScrollPanel = (): HTMLElement | null =>
  document.querySelector('#editor-panel') as HTMLElement | null

export const PreviewFindBar: FC<PreviewFindBarProps> = ({
  activeId,
  initialQuery,
  initialQueryNonce,
  onDismiss,
}) => {
  const { t } = useTranslation()
  const { addCommand } = useCommandStore()
  const [query, setQuery] = useState(initialQuery ?? '')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [total, setTotal] = useState(0)
  const [capped, setCapped] = useState(false)
  const marksRef = useRef<HTMLElement[]>([])
  const rootRef = useRef<HTMLElement | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  useEffect(() => {
    if (initialQuery) {
      setQuery(initialQuery)
    }
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [initialQuery, initialQueryNonce])

  useEffect(() => {
    const root = getActivePreviewRoot()
    if (rootRef.current && rootRef.current !== root) {
      clearPreviewHighlights(rootRef.current)
    }
    rootRef.current = root

    if (!root || !query) {
      clearPreviewHighlights(root)
      marksRef.current = []
      setTotal(0)
      setCapped(false)
      setActiveIndex(null)
      return
    }

    const timer = window.setTimeout(() => {
      const result = highlightPreviewMatches(root, query, { caseSensitive })
      marksRef.current = result.marks
      setTotal(result.total)
      setCapped(result.capped)
      if (result.marks.length > 0) {
        const activated = activatePreviewMatch(result.marks, 0, getScrollPanel())
        setActiveIndex(activated)
      } else {
        setActiveIndex(null)
      }
    }, 80)

    return () => {
      window.clearTimeout(timer)
    }
  }, [query, caseSensitive, activeId])

  useEffect(() => {
    return () => {
      clearPreviewHighlights(rootRef.current)
      marksRef.current = []
    }
  }, [])

  const stepMatch = useCallback((delta: 1 | -1) => {
    const marks = marksRef.current
    if (!marks.length) return
    setActiveIndex((prev) => {
      const next = prev === null ? 0 : prev + delta
      return activatePreviewMatch(marks, next, getScrollPanel())
    })
  }, [])

  const handleClose = useCallback(() => {
    clearPreviewHighlights(rootRef.current)
    marksRef.current = []
    onDismiss()
  }, [onDismiss])

  useEffect(() => {
    addCommand({ id: 'app_findNext', handler: () => stepMatch(1) })
    addCommand({ id: 'app_findPrev', handler: () => stepMatch(-1) })
    addCommand({ id: 'app_stopFindEditor', handler: handleClose })
  }, [addCommand, stepMatch, handleClose])

  const counterText = !query
    ? ''
    : total === 0
      ? t('find.no_results', { defaultValue: 'No results' })
      : `${(activeIndex ?? 0) + 1} / ${capped ? `${marksRef.current.length}+` : total}`

  return (
    <Bar data-testid='preview-find-bar'>
      <SearchInput
        ref={inputRef}
        type='search'
        value={query}
        placeholder={t('find.placeholder', { defaultValue: 'Find in document…' })}
        aria-label={t('find.placeholder', { defaultValue: 'Find in document' })}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            stepMatch(e.shiftKey ? -1 : 1)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            handleClose()
          }
        }}
      />
      <CaseToggle
        type='button'
        $active={caseSensitive}
        title={t('find.case_sensitive', { defaultValue: 'Match Case' })}
        aria-pressed={caseSensitive}
        onClick={() => setCaseSensitive((v) => !v)}
      >
        Aa
      </CaseToggle>
      <Counter aria-live='polite'>{counterText}</Counter>
      <MfIconButton
        size='small'
        icon='ri-arrow-up-s-line'
        ariaLabel={t('find.previous', { defaultValue: 'Previous match' })}
        onClick={() => stepMatch(-1)}
      />
      <MfIconButton
        size='small'
        icon='ri-arrow-down-s-line'
        ariaLabel={t('find.next', { defaultValue: 'Next match' })}
        onClick={() => stepMatch(1)}
      />
      <MfIconButton
        size='small'
        icon='ri-close-line'
        ariaLabel={t('common.close', { defaultValue: 'Close search' })}
        onClick={handleClose}
      />
    </Bar>
  )
}
