import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import {connect} from 'react-redux';

import LocalProjectsComponent from '../components/local-projects/local-projects.jsx';
import {
    base64ToUint8Array,
    deleteProject,
    getProjectData,
    listProjects
} from '../lib/local-projects';
import {closeLocalProjects} from '../reducers/modals';
import {setProjectUnchanged} from '../reducers/project-changed';
import {setProjectTitle} from '../reducers/project-title';

class LocalProjects extends React.Component {
    constructor (props) {
        super(props);
        this.state = {
            projects: [],
            busy: false,
            error: ''
        };
        bindAll(this, [
            'handleDelete',
            'handleLoad',
            'refreshProjects'
        ]);
    }
    componentDidMount () {
        if (this.props.isOpen) this.refreshProjects();
    }
    componentDidUpdate (prevProps) {
        if (this.props.isOpen &&
            (!prevProps.isOpen || prevProps.username !== this.props.username)) {
            this.refreshProjects();
        }
    }
    getUsername () {
        return this.props.username || 'guest';
    }
    refreshProjects () {
        try {
            this.setState({
                projects: listProjects(this.getUsername()),
                error: ''
            });
        } catch (error) {
            this.setState({error: error.message});
        }
    }
    async handleLoad (event) {
        const id = event.currentTarget.getAttribute('data-project-id');
        if (this.state.busy) return;
        if (this.props.projectChanged &&
            !confirm('打开项目会替换当前未保存的修改，是否继续？')) { // eslint-disable-line no-alert
            return;
        }
        const project = this.state.projects.find(item => item.id === id);
        if (!project) return;
        this.setState({busy: true, error: ''});
        try {
            const data = getProjectData(this.getUsername(), id);
            if (!data) throw new Error('找不到这个项目，它可能已被删除');
            await this.props.vm.loadProject(base64ToUint8Array(data));
            this.props.onSetProjectTitle(project.name);
            this.props.onSetProjectUnchanged();
            this.props.onClose();
        } catch (error) {
            this.setState({error: `项目打开失败：${error.message || error}`});
        } finally {
            this.setState({busy: false});
        }
    }
    handleDelete (event) {
        const id = event.currentTarget.getAttribute('data-project-id');
        if (this.state.busy) return;
        if (!confirm('确定要删除这个本地项目吗？此操作无法撤销。')) return; // eslint-disable-line no-alert
        try {
            deleteProject(this.getUsername(), id);
            this.refreshProjects();
        } catch (error) {
            this.setState({error: error.message});
        }
    }
    render () {
        return (
            <LocalProjectsComponent
                busy={this.state.busy}
                error={this.state.error}
                isOpen={this.props.isOpen}
                projects={this.state.projects}
                onClose={this.props.onClose}
                onDelete={this.handleDelete}
                onLoad={this.handleLoad}
            />
        );
    }
}

LocalProjects.propTypes = {
    isOpen: PropTypes.bool.isRequired,
    onClose: PropTypes.func.isRequired,
    onSetProjectTitle: PropTypes.func.isRequired,
    onSetProjectUnchanged: PropTypes.func.isRequired,
    projectChanged: PropTypes.bool,
    username: PropTypes.string,
    vm: PropTypes.shape({
        loadProject: PropTypes.func.isRequired
    }).isRequired
};

const mapStateToProps = state => ({
    isOpen: state.scratchGui.modals.localProjects,
    projectChanged: state.scratchGui.projectChanged,
    username: state.session.session.user ? state.session.session.user.username : null,
    vm: state.scratchGui.vm
});

const mapDispatchToProps = dispatch => ({
    onClose: () => dispatch(closeLocalProjects()),
    onSetProjectTitle: title => dispatch(setProjectTitle(title)),
    onSetProjectUnchanged: () => dispatch(setProjectUnchanged())
});

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(LocalProjects);
