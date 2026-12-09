import { MODAL_CONFIRM_ID } from '@/components/Modal'
import { getFileObject, getSaveOpenedEditorEntries } from '@/helper/files'
import { useEditorStateStore } from '@/stores'
import NiceModal from '@ebay/nice-modal-react'
import { t } from 'i18next'
import { Button, toast } from 'zens'

interface CheckUnsavedFilesParams {
  fileIds: string[] | (() => string[])
  onSaveAndClose?: () => void | Promise<void>
  onUnsavedAndClose?: () => void | Promise<void>
}
export const checkUnsavedFiles = (params: CheckUnsavedFilesParams) => {
  const isDirty = (id: string) => useEditorStateStore.getState().idStateMap.get(id)?.hasUnsavedChanges
  const getFileIds = () => typeof params.fileIds === 'function' ? params.fileIds() : params.fileIds
  const hasUnsavedFiles = getFileIds().filter(isDirty)
  if (hasUnsavedFiles.length > 0) {
    NiceModal.show(MODAL_CONFIRM_ID, {
      title: t('confirm.close.title'),
      content: (
        <div>
          {t('confirm.close.description')}
          <div style={{ marginLeft: '1em', marginTop: '0.5em' }}>
            {hasUnsavedFiles.map((id) => (
              <div
                key={id}
                style={{
                  fontSize: '0.85em',
                  marginBottom: '0.5em',
                }}
              >
                {getFileObject(id)?.name}
              </div>
            ))}
          </div>
        </div>
      ),
      actionsGenerater: (hideModal: () => void) => [
        <Button
          key='confirm'
          btnType='primary'
          onClick={async () => {
            hideModal()
            try {
              for (const id of getFileIds()) {
                if (!isDirty(id)) continue
                const save = getSaveOpenedEditorEntries(id)
                if (!save) return
                await save()
                // A cancelled dialog or failed write leaves the document dirty.
                if (isDirty(id)) return
              }
              if (!getFileIds().some(isDirty)) await params.onSaveAndClose?.()
            } catch (error) {
              toast.error(String(error))
            }
          }}
        >
          {t('action.save_and_close')}
        </Button>,
        <Button
          key='unsaved'
          onClick={() => {
            hideModal()
            return params.onUnsavedAndClose?.()
          }}
        >
          {t('action.unsave_and_close')}
        </Button>,
        <Button key='cancel' onClick={hideModal}>
          {t('common.cancel')}
        </Button>,
      ],
    })
  }

  return hasUnsavedFiles.length
}
